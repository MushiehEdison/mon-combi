-- Step 11: server-authoritative payments, boarding codes, audit events and driver payouts.

alter table public.payments
  add column if not exists payer_phone text,
  add column if not exists payout_id uuid;

create table public.payment_events (
  id uuid primary key default extensions.uuid_generate_v4(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  provider_reference text unique,
  created_at timestamptz not null default now()
);

create table public.payouts (
  id uuid primary key default extensions.uuid_generate_v4(),
  driver_id uuid not null references public.profiles(id) on delete restrict,
  amount integer not null check (amount > 0),
  status text not null default 'a_verser' check (status in ('a_verser','verse')),
  method text not null check (method in ('mtn_momo','orange_money','virement','especes')),
  reference text,
  paid_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint payouts_paid_at_consistent check ((status = 'verse') = (paid_at is not null))
);

alter table public.payments
  add constraint payments_payout_id_fk foreign key (payout_id) references public.payouts(id) on delete restrict;

create index payment_events_payment_created_idx on public.payment_events(payment_id, created_at desc);
create index payouts_driver_created_idx on public.payouts(driver_id, created_at desc);
create index payments_driver_payout_idx on public.payments(payout_id) where payout_id is not null;
create unique index payments_one_active_per_request_idx on public.payments(request_id) where status in ('en_attente','paye');

alter table public.payment_events enable row level security;
alter table public.payouts enable row level security;
revoke all on public.payment_events, public.payouts from anon, authenticated;
grant select on public.payment_events, public.payouts to authenticated;
revoke insert,update,delete on public.payments,public.boarding_codes from authenticated;
drop policy if exists payments_admin_insert on public.payments;
drop policy if exists payments_admin_update on public.payments;
drop policy if exists payments_admin_delete on public.payments;
drop policy if exists boarding_codes_admin_insert on public.boarding_codes;
drop policy if exists boarding_codes_admin_update on public.boarding_codes;
drop policy if exists boarding_codes_admin_delete on public.boarding_codes;

drop policy if exists payments_select_parties_admin on public.payments;
create policy payments_select_passenger_or_admin on public.payments for select to authenticated
  using (
    (select public.is_admin())
    or exists(select 1 from public.requests r where r.id=payments.request_id and r.passenger_id=(select auth.uid()))
  );
drop policy if exists boarding_codes_select_parties_admin on public.boarding_codes;
create policy boarding_codes_select_passenger_or_admin on public.boarding_codes for select to authenticated
  using (
    (select public.is_admin())
    or exists(select 1 from public.requests r where r.id=boarding_codes.request_id and r.passenger_id=(select auth.uid()))
  );
create policy payment_events_admin_select on public.payment_events for select to authenticated
  using ((select public.is_admin()));
create policy payouts_driver_or_admin_select on public.payouts for select to authenticated
  using (driver_id=(select auth.uid()) or (select public.is_admin()));

create or replace function public.start_payment(p_request_id uuid,p_method public.payment_method,p_phone text)
returns public.payments
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid();
  request_row public.requests%rowtype;
  trip_row public.trips%rowtype;
  amount_fcfa integer;
  commission_rate numeric;
  commission_fcfa integer;
  result public.payments%rowtype;
  normalized_phone text;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  if p_method is null then raise exception 'Choisissez un moyen de paiement.'; end if;
  normalized_phone:=regexp_replace(coalesce(p_phone,''),'[\s().-]','','g');
  if normalized_phone ~ '^2376[0-9]{8}$' then normalized_phone:='+'||normalized_phone; end if;
  if normalized_phone !~ '^\+2376[0-9]{8}$' then raise exception 'Numéro Mobile Money invalide.'; end if;

  select * into request_row from public.requests r
    where r.id=p_request_id and r.passenger_id=actor for update;
  if not found then raise exception 'Demande introuvable.' using errcode='P0002'; end if;
  if request_row.status<>'confirmee' or request_row.trip_id is null then
    raise exception 'La demande doit être confirmée avant le paiement.';
  end if;
  select * into trip_row from public.trips t
    where t.id=request_row.trip_id and t.status='confirme' for share;
  if not found then raise exception 'Le départ doit être confirmé avant le paiement.'; end if;
  if exists(select 1 from public.payments p where p.request_id=request_row.id and p.status in ('en_attente','paye')) then
    raise exception 'Un paiement est déjà en attente ou confirmé pour cette demande.';
  end if;

  select (c.value #>> '{}')::numeric into commission_rate
    from public.config c where c.key='commission_rate';
  if commission_rate is null or commission_rate<0 or commission_rate>1 then
    raise exception 'Le taux de commission n’est pas correctement configuré.';
  end if;
  amount_fcfa:=request_row.seats*trip_row.price_per_seat;
  commission_fcfa:=round(amount_fcfa*commission_rate)::integer;
  insert into public.payments(request_id,amount,commission_rate,commission_amount,driver_net,method,status,payer_phone)
  values(request_row.id,amount_fcfa,commission_rate,commission_fcfa,amount_fcfa-commission_fcfa,p_method,'en_attente',normalized_phone)
  returning * into result;
  insert into public.payment_events(payment_id,event_type,payload)
  values(result.id,'payment_started',jsonb_build_object('method',p_method,'created_at',result.created_at));
  return result;
end $$;
revoke all on function public.start_payment(uuid,public.payment_method,text) from public,anon;
grant execute on function public.start_payment(uuid,public.payment_method,text) to authenticated;

create or replace function public.get_my_payment_context(p_request_id uuid)
returns table(request_id uuid,request_status public.request_status,trip_id uuid,trip_status public.trip_status,
  origin_point text,origin_city text,destination_city text,destination_label text,seats integer,
  price_per_seat integer,depart_at timestamptz,payment_eligible boolean,amount integer)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  return query
  select r.id,r.status,t.id,t.status,p.name,p.city,r.destination_city,r.destination_label,r.seats,t.price_per_seat,r.depart_at,
    (r.status='confirmee' and t.status='confirme'),r.seats*t.price_per_seat
  from public.requests r join public.trips t on t.id=r.trip_id
  join public.pickup_points p on p.id=r.origin_point_id
  where r.id=p_request_id and r.passenger_id=auth.uid();
end $$;
revoke all on function public.get_my_payment_context(uuid) from public,anon;
grant execute on function public.get_my_payment_context(uuid) to authenticated;

create or replace function public.get_trip_price_totals(p_trip_ids uuid[],p_seats integer)
returns table(trip_id uuid,total_amount integer)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  if p_seats is null or p_seats not between 1 and 10 then raise exception 'Nombre de places invalide.'; end if;
  return query select t.id,t.price_per_seat*p_seats
    from public.trips t
    where t.id=any(coalesce(p_trip_ids,array[]::uuid[])) and t.status in ('ouvert','confirme');
end $$;
revoke all on function public.get_trip_price_totals(uuid[],integer) from public,anon;
grant execute on function public.get_trip_price_totals(uuid[],integer) to authenticated;

create or replace function public.get_my_request_totals(p_request_ids uuid[])
returns table(request_id uuid,total_amount integer)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  return query select r.id,coalesce(t.price_per_seat,r.price_per_seat)*r.seats
    from public.requests r left join public.trips t on t.id=r.trip_id
    where r.id=any(coalesce(p_request_ids,array[]::uuid[])) and r.passenger_id=auth.uid();
end $$;
revoke all on function public.get_my_request_totals(uuid[]) from public,anon;
grant execute on function public.get_my_request_totals(uuid[]) to authenticated;

create or replace function public.get_my_payment_details(p_request_id uuid)
returns table(payment_id uuid,status public.payment_status,amount integer,method public.payment_method,
  provider_reference text,paid_at timestamptz,created_at timestamptz,boarding_code text,
  origin_point text,origin_city text,destination_city text,destination_label text,seats integer,depart_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  return query
  select pay.id,pay.status,pay.amount,pay.method,pay.provider_reference,pay.paid_at,pay.created_at,
    case when pay.status='paye' then bc.code else null end,
    point.name,point.city,r.destination_city,r.destination_label,r.seats,r.depart_at
  from public.requests r
  join public.payments pay on pay.request_id=r.id
  join public.pickup_points point on point.id=r.origin_point_id
  left join public.boarding_codes bc on bc.request_id=r.id
  where r.id=p_request_id and r.passenger_id=auth.uid()
  order by pay.created_at desc limit 1;
end $$;
revoke all on function public.get_my_payment_details(uuid) from public,anon;
grant execute on function public.get_my_payment_details(uuid) to authenticated;

create or replace function public.get_my_payment_instructions(p_payment_id uuid)
returns table(payment_id uuid,amount integer,method public.payment_method,payer_phone text)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  return query select p.id,p.amount,p.method,p.payer_phone
    from public.payments p join public.requests r on r.id=p.request_id
    where p.id=p_payment_id and p.status='en_attente' and r.passenger_id=auth.uid();
end $$;
revoke all on function public.get_my_payment_instructions(uuid) from public,anon;
grant execute on function public.get_my_payment_instructions(uuid) to authenticated;

create or replace function public.get_my_payment_receipt(p_payment_id uuid)
returns table(payment_id uuid,status public.payment_status,amount integer,method public.payment_method,
  provider_reference text,paid_at timestamptz,created_at timestamptz,origin_point text,origin_city text,
  destination_city text,destination_label text,seats integer,depart_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  return query
  select pay.id,pay.status,pay.amount,pay.method,pay.provider_reference,pay.paid_at,pay.created_at,
    point.name,point.city,r.destination_city,r.destination_label,r.seats,r.depart_at
  from public.payments pay join public.requests r on r.id=pay.request_id
  join public.pickup_points point on point.id=r.origin_point_id
  where pay.id=p_payment_id and r.passenger_id=auth.uid() and pay.status='paye';
end $$;
revoke all on function public.get_my_payment_receipt(uuid) from public,anon;
grant execute on function public.get_my_payment_receipt(uuid) to authenticated;

create or replace function public.get_my_payment_state(p_payment_id uuid)
returns table(status public.payment_status,created_at timestamptz,expires_at timestamptz,provider_reference text)
language plpgsql security definer set search_path = '' as $$
declare payment_row public.payments%rowtype;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  select p.* into payment_row from public.payments p join public.requests r on r.id=p.request_id
    where p.id=p_payment_id and r.passenger_id=auth.uid() for update of p;
  if not found then return; end if;
  if payment_row.status='en_attente' and payment_row.created_at<=now()-interval '15 minutes' then
    update public.payments set status='echoue',updated_at=now() where id=payment_row.id returning * into payment_row;
    insert into public.payment_events(payment_id,event_type,payload)
      values(payment_row.id,'payment_expired',jsonb_build_object('expired_at',now(),'expired_by_poll',true));
    insert into public.notifications(user_id,title,body,data)
      select r.passenger_id,'Paiement expiré','Le délai de 15 minutes est dépassé. Vous pouvez réessayer votre paiement.',jsonb_build_object('event','payment_expired','route','/passenger/point','request_id',r.id)
      from public.requests r where r.id=payment_row.request_id;
  end if;
  return query select payment_row.status,payment_row.created_at,payment_row.created_at+interval '15 minutes',payment_row.provider_reference;
end $$;
revoke all on function public.get_my_payment_state(uuid) from public,anon;
grant execute on function public.get_my_payment_state(uuid) to authenticated;

create or replace function public.cancel_pending_payment(p_payment_id uuid)
returns public.payment_status
language plpgsql security definer set search_path = '' as $$
declare result public.payments%rowtype;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  update public.payments p set status='echoue',updated_at=now()
    where p.id=p_payment_id and p.status='en_attente'
      and exists(select 1 from public.requests r where r.id=p.request_id and r.passenger_id=auth.uid())
    returning p.* into result;
  if not found then raise exception 'Ce paiement ne peut plus être annulé.'; end if;
  insert into public.payment_events(payment_id,event_type,payload)
    values(result.id,'payment_cancelled',jsonb_build_object('cancelled_by',auth.uid()));
  insert into public.notifications(user_id,title,body,data)
    values(auth.uid(),'Paiement annulé','Votre tentative de paiement a été annulée. Vous pouvez réessayer.',jsonb_build_object('event','payment_cancelled','route','/passenger/point','request_id',result.request_id));
  return result.status;
end $$;
revoke all on function public.cancel_pending_payment(uuid) from public,anon;
grant execute on function public.cancel_pending_payment(uuid) to authenticated;

create or replace function public.set_payment_provider_reference(p_payment_id uuid,p_reference text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception 'Fonction réservée au serveur de paiement.' using errcode='42501';
  end if;
  if p_reference is null or length(trim(p_reference))=0 or length(p_reference)>200 then
    raise exception 'Référence de paiement invalide.';
  end if;
  update public.payments set provider_reference=trim(p_reference),updated_at=now()
    where id=p_payment_id and status='en_attente';
  if not found then raise exception 'Paiement en attente introuvable.'; end if;
end $$;
revoke all on function public.set_payment_provider_reference(uuid,text) from public,anon,authenticated;
grant execute on function public.set_payment_provider_reference(uuid,text) to service_role;

create or replace function public.fail_payment(p_payment_id uuid,p_reason text)
returns public.payment_status language plpgsql security definer set search_path = '' as $$
declare result public.payments%rowtype;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception 'Fonction réservée au serveur de paiement.' using errcode='42501';
  end if;
  update public.payments set status='echoue',updated_at=now()
    where id=p_payment_id and status='en_attente' returning * into result;
  if not found then
    select * into result from public.payments where id=p_payment_id;
    if not found then raise exception 'Paiement introuvable.'; end if;
    return result.status;
  end if;
  insert into public.payment_events(payment_id,event_type,payload)
    values(result.id,'provider_payment_failed',jsonb_build_object('reason',left(coalesce(p_reason,'Paiement refusé'),200)));
  insert into public.notifications(user_id,title,body,data)
    select r.passenger_id,'Paiement refusé','Le paiement n’a pas abouti. Vérifiez vos informations et réessayez.',jsonb_build_object('event','payment_failed','route','/passenger/point','request_id',r.id)
    from public.requests r where r.id=result.request_id;
  return result.status;
end $$;
revoke all on function public.fail_payment(uuid,text) from public,anon,authenticated;
grant execute on function public.fail_payment(uuid,text) to service_role;

create or replace function public.mark_payment_paid(p_payment_id uuid)
returns public.payments
language plpgsql security definer set search_path = '' as $$
declare
  payment_row public.payments%rowtype;
  request_row public.requests%rowtype;
  trip_driver uuid;
  candidate text;
  random_bytes bytea;
  random_number bigint;
  i integer;
begin
  if coalesce(auth.role(),'')<>'service_role' and not public.is_admin() then
    raise exception 'Seule l’équipe de paiement peut confirmer un paiement.' using errcode='42501';
  end if;
  select * into payment_row from public.payments where id=p_payment_id for update;
  if not found then raise exception 'Paiement introuvable.' using errcode='P0002'; end if;
  if payment_row.status='paye' then return payment_row; end if;
  if payment_row.status in ('echoue','rembourse') then return payment_row; end if;
  if payment_row.status<>'en_attente' then raise exception 'Ce paiement n’est plus en attente.'; end if;
  if payment_row.created_at<=now()-interval '15 minutes' then
    update public.payments set status='echoue',updated_at=now() where id=payment_row.id returning * into payment_row;
    insert into public.payment_events(payment_id,event_type,payload)
      values(payment_row.id,'payment_expired',jsonb_build_object('expired_at',now(),'reason','confirmation_after_expiry'));
    select r.* into request_row from public.requests r where r.id=payment_row.request_id;
    insert into public.notifications(user_id,title,body,data)
      values(request_row.passenger_id,'Paiement expiré','La confirmation est arrivée après le délai de 15 minutes. Vous pouvez réessayer.',jsonb_build_object('event','payment_expired','route','/passenger/point','request_id',request_row.id));
    return payment_row;
  end if;
  select r.* into request_row from public.requests r where r.id=payment_row.request_id for update;
  if request_row.status<>'confirmee' then raise exception 'La demande n’est plus en attente de paiement.'; end if;
  select t.driver_id into trip_driver from public.trips t where t.id=request_row.trip_id and t.status='confirme' for update;
  if trip_driver is null then raise exception 'Le départ n’est plus confirmé.'; end if;

  update public.payments set status='paye',paid_at=now(),updated_at=now()
    where id=payment_row.id returning * into payment_row;
  update public.requests set status='payee',updated_at=now() where id=request_row.id;
  for i in 1..100 loop
    random_bytes:=pg_catalog.uuid_send(extensions.uuid_generate_v4());
    random_number:=pg_catalog.get_byte(random_bytes,0)::bigint*16777216
      +pg_catalog.get_byte(random_bytes,1)::bigint*65536
      +pg_catalog.get_byte(random_bytes,2)::bigint*256
      +pg_catalog.get_byte(random_bytes,3)::bigint;
    candidate:=lpad((random_number % 1000000)::text,6,'0');
    insert into public.boarding_codes(request_id,trip_id,code)
      values(request_row.id,request_row.trip_id,candidate) on conflict(trip_id,code) do nothing;
    if found then exit; end if;
  end loop;
  if i>100 then raise exception 'Impossible de générer un code d’embarquement unique.'; end if;
  insert into public.payment_events(payment_id,event_type,payload)
    values(payment_row.id,'payment_confirmed',jsonb_build_object('paid_at',payment_row.paid_at));
  insert into public.notifications(user_id,title,body,data) values
    (request_row.passenger_id,'Paiement confirmé','Votre paiement est confirmé. Votre code d’embarquement est disponible dans l’onglet Point.',jsonb_build_object('event','payment_confirmed','route','/passenger/point','request_id',request_row.id)),
    (trip_driver,'Paiement confirmé','Le paiement d’un passager est confirmé. Son code sera présenté à la montée.',jsonb_build_object('event','payment_confirmed','route','/driver','trip_id',request_row.trip_id,'request_id',request_row.id));
  return payment_row;
end $$;
revoke all on function public.mark_payment_paid(uuid) from public,anon;
grant execute on function public.mark_payment_paid(uuid) to authenticated,service_role;
drop trigger if exists step10_payment_notifications on public.payments;

create or replace function public.expire_pending_payments()
returns integer language plpgsql security definer set search_path = '' as $$
declare expired_count integer:=0;
begin
  if auth.uid() is not null and coalesce(auth.role(),'')<>'service_role' then
    raise exception 'Traitement réservé au planificateur serveur.' using errcode='42501';
  end if;
  with expired as (
    update public.payments p set status='echoue',updated_at=now()
    where p.status='en_attente' and p.created_at<=now()-interval '15 minutes'
    returning p.id,p.request_id
  ), events as (
    insert into public.payment_events(payment_id,event_type,payload)
    select id,'payment_expired',jsonb_build_object('expired_at',now()) from expired returning payment_id
  )
  insert into public.notifications(user_id,title,body,data)
  select r.passenger_id,'Paiement expiré','Le délai de 15 minutes est dépassé. Vous pouvez réessayer votre paiement.',jsonb_build_object('event','payment_expired','route','/passenger/point','request_id',r.id)
  from expired e join public.requests r on r.id=e.request_id;
  get diagnostics expired_count=row_count;
  return expired_count;
end $$;
revoke all on function public.expire_pending_payments() from public,anon,authenticated;
grant execute on function public.expire_pending_payments() to service_role;

create or replace function public.refund_payments_for_cancelled_trip()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pay record;
begin
  if new.status<>'annule' or old.status=new.status then return new; end if;
  for pay in
    select p.id,p.request_id,p.status,r.passenger_id
    from public.payments p join public.requests r on r.id=p.request_id
    where r.trip_id=new.id and p.status in ('paye','en_attente')
    for update of p
  loop
    if pay.status='paye' then
      update public.payments set status='rembourse',updated_at=now() where id=pay.id;
      insert into public.payment_events(payment_id,event_type,payload)
        values(pay.id,'refund_required',jsonb_build_object('reason','trip_cancelled','manual_refund_required',true,'trip_id',new.id));
      insert into public.notifications(user_id,title,body,data)
        values(pay.passenger_id,'Remboursement à traiter','Le départ est annulé. L’équipe doit effectuer votre remboursement manuellement.',jsonb_build_object('event','refund_required','manual_refund_required',true,'route','/passenger/point','request_id',pay.request_id));
    else
      update public.payments set status='echoue',updated_at=now() where id=pay.id;
      insert into public.payment_events(payment_id,event_type,payload)
        values(pay.id,'payment_cancelled_trip',jsonb_build_object('trip_id',new.id));
      insert into public.notifications(user_id,title,body,data)
        values(pay.passenger_id,'Paiement annulé','Le départ est annulé. Aucune confirmation de paiement n’a été enregistrée ; vous pouvez contacter l’équipe si nécessaire.',jsonb_build_object('event','payment_cancelled_trip','route','/passenger/point','request_id',pay.request_id));
    end if;
  end loop;
  return new;
end $$;
create trigger trips_refund_payments_on_cancel
after update of status on public.trips
for each row when (new.status='annule' and old.status is distinct from new.status)
execute function public.refund_payments_for_cancelled_trip();
revoke all on function public.refund_payments_for_cancelled_trip() from public,anon,authenticated;

create or replace function public.create_driver_payout(
  p_driver_id uuid,p_payment_ids uuid[],p_method text,p_reference text default null
) returns public.payouts
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid();
  payment_count integer;
  payout_amount integer;
  result public.payouts%rowtype;
begin
  if coalesce(auth.role(),'')<>'service_role' and not public.is_admin() then
    raise exception 'Seule l’équipe peut créer un versement.' using errcode='42501';
  end if;
  if p_method not in ('mtn_momo','orange_money','virement','especes') then raise exception 'Moyen de versement invalide.'; end if;
  if p_payment_ids is null or cardinality(p_payment_ids)=0 then raise exception 'Sélectionnez au moins un paiement.'; end if;
  select count(*)::integer,coalesce(sum(p.driver_net),0)::integer into payment_count,payout_amount
  from public.payments p join public.requests r on r.id=p.request_id
  join public.trips t on t.id=r.trip_id
  join public.boarding_codes bc on bc.request_id=r.id and bc.validated_at is not null
  where p.id=any(p_payment_ids) and p.status='paye' and p.payout_id is null
    and r.status='terminee' and t.status='termine' and t.driver_id=p_driver_id;
  if payment_count<>cardinality(p_payment_ids) or payout_amount<=0 then
    raise exception 'Les paiements doivent être confirmés, embarqués, terminés et non encore versés.';
  end if;
  insert into public.payouts(driver_id,amount,status,method,reference,created_by)
    values(p_driver_id,payout_amount,'a_verser',p_method,nullif(trim(p_reference),''),actor)
    returning * into result;
  update public.payments set payout_id=result.id
    where id=any(p_payment_ids) and payout_id is null;
  get diagnostics payment_count=row_count;
  if payment_count<>cardinality(p_payment_ids) then raise exception 'Un paiement a déjà été affecté à un autre versement.'; end if;
  return result;
end $$;
revoke all on function public.create_driver_payout(uuid,uuid[],text,text) from public,anon;
grant execute on function public.create_driver_payout(uuid,uuid[],text,text) to authenticated,service_role;

create or replace function public.mark_payout_paid(p_payout_id uuid)
returns public.payouts
language plpgsql security definer set search_path = '' as $$
declare result public.payouts%rowtype;
begin
  if coalesce(auth.role(),'')<>'service_role' and not public.is_admin() then
    raise exception 'Seule l’équipe peut confirmer un versement.' using errcode='42501';
  end if;
  select * into result from public.payouts where id=p_payout_id for update;
  if not found then raise exception 'Versement introuvable.' using errcode='P0002'; end if;
  if result.status='verse' then return result; end if;
  update public.payouts set status='verse',paid_at=now() where id=p_payout_id returning * into result;
  return result;
end $$;
revoke all on function public.mark_payout_paid(uuid) from public,anon;
grant execute on function public.mark_payout_paid(uuid) to authenticated,service_role;

create or replace function public.get_driver_earnings(p_period text default 'month')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); result jsonb;
begin
  if actor is null or not exists(select 1 from public.driver_profiles d where d.user_id=actor) then
    raise exception 'Accès réservé au compte conducteur.' using errcode='42501';
  end if;
  if p_period not in ('today','week','month') then raise exception 'Période invalide.'; end if;
  with eligible as (
    select pay.id payment_id,t.id trip_id,t.depart_at,point.name point_name,t.destination_city,
      r.seats,coalesce(nullif(split_part(passenger.full_name,' ',1),''),'Voyageur') passenger_name,
      pay.amount,pay.commission_amount,pay.driver_net,pay.payout_id,po.status payout_state,po.reference payout_reference,
      pay.paid_at,pay.created_at payment_created_at
    from public.payments pay join public.requests r on r.id=pay.request_id
    join public.trips t on t.id=r.trip_id and t.status='termine' and t.driver_id=actor
    join public.pickup_points point on point.id=t.origin_point_id
    join public.profiles passenger on passenger.id=r.passenger_id
    join public.boarding_codes bc on bc.request_id=r.id and bc.validated_at is not null
    left join public.payouts po on po.id=pay.payout_id
    where pay.status='paye' and r.status='terminee'
      and case p_period
        when 'today' then t.depart_at>=date_trunc('day',now())
        when 'week' then t.depart_at>=date_trunc('week',now())
        else t.depart_at>=date_trunc('month',now())
      end
  )
  select jsonb_build_object(
    'amount_due',coalesce((select sum(pay.driver_net) from public.payments pay
      join public.requests r on r.id=pay.request_id join public.trips t on t.id=r.trip_id
      join public.boarding_codes bc on bc.request_id=r.id and bc.validated_at is not null
      where t.driver_id=actor and t.status='termine' and r.status='terminee' and pay.status='paye' and pay.payout_id is null),0),
    'amount_paid',coalesce((select sum(po.amount) from public.payouts po where po.driver_id=actor and po.status='verse'),0),
    'payments',coalesce((select jsonb_agg(jsonb_build_object(
      'payment_id',e.payment_id,'trip_id',e.trip_id,'depart_at',e.depart_at,'point_name',e.point_name,
      'destination_city',e.destination_city,'seats',e.seats,'passenger_name',e.passenger_name,
      'gross',e.amount,'commission',e.commission_amount,'net',e.driver_net,
      'payout_status',case when e.payout_state='verse' then 'verse' else 'a_verser' end,
      'payout_reference',e.payout_reference,'paid_at',e.paid_at
    ) order by e.depart_at desc) from eligible e),'[]'::jsonb),
    'payouts',coalesce((select jsonb_agg(jsonb_build_object(
      'id',po.id,'amount',po.amount,'status',po.status,'method',po.method,
      'reference',po.reference,'paid_at',po.paid_at,'created_at',po.created_at
    ) order by po.created_at desc) from public.payouts po where po.driver_id=actor),'[]'::jsonb)
  ) into result;
  return result;
end $$;
revoke all on function public.get_driver_earnings(text) from public,anon;
grant execute on function public.get_driver_earnings(text) to authenticated;

do $$ begin
  if exists(select 1 from pg_available_extensions where name='pg_cron') then
    execute 'create extension if not exists pg_cron';
  end if;
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname='expire-pending-payments-15m';
    perform cron.schedule('expire-pending-payments-15m','* * * * *','select public.expire_pending_payments();');
  else
    raise notice 'pg_cron unavailable; schedule public.expire_pending_payments() every minute with service_role.';
  end if;
exception when undefined_table or undefined_function or insufficient_privilege then
  raise notice 'Unable to configure pg_cron; schedule public.expire_pending_payments() every minute with service_role.';
end $$;
