create or replace function public.notify_step10_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  passenger_id uuid;
  route text;
  payment_confirmed boolean := false;
begin
  if tg_table_name = 'requests' then
    if tg_op = 'UPDATE' then
      if old.status = 'en_attente' and new.status = 'confirmee' then
        insert into public.notifications(user_id, title, body, data)
        values (
          new.passenger_id,
          'Demande acceptée',
          'Le conducteur a accepté votre demande.',
          jsonb_build_object('event', 'request_accepted', 'route', '/passenger/point', 'request_id', new.id)
        );
      elsif old.status = 'payee' and new.status = 'en_cours' then
        insert into public.notifications(user_id, title, body, data)
        values (
          new.passenger_id,
          'Trajet démarré',
          'Votre conducteur a démarré le trajet.',
          jsonb_build_object('event', 'trip_started', 'route', '/passenger/point', 'request_id', new.id)
        );
      end if;
    end if;
  elsif tg_table_name = 'payments' then
    if tg_op = 'INSERT' then
      payment_confirmed := new.status = 'paye' and new.paid_at is not null;
    elsif tg_op = 'UPDATE' then
      payment_confirmed := new.status = 'paye' and new.paid_at is not null and old.paid_at is null;
    end if;

    if payment_confirmed then
      select r.passenger_id into passenger_id
      from public.requests r
      where r.id = new.request_id;
      insert into public.notifications(user_id, title, body, data)
      values (
        passenger_id,
        'Paiement confirmé',
        'Votre paiement est confirmé. Le trajet est prêt à être suivi.',
        jsonb_build_object('event', 'payment_confirmed', 'route', '/passenger/point', 'request_id', new.request_id)
      );
    end if;
  elsif tg_table_name = 'driver_profiles' then
    if tg_op = 'UPDATE'
      and old.verification_status is distinct from new.verification_status
      and new.verification_status in ('valide', 'refuse') then
      insert into public.notifications(user_id, title, body, data)
      values (
        new.user_id,
        case new.verification_status when 'valide' then 'Compte vérifié' else 'Vérification à corriger' end,
        case new.verification_status
          when 'valide' then 'Votre compte conducteur a été vérifié.'
          else coalesce(new.rejection_reason, 'Votre dossier doit être corrigé.')
        end,
        jsonb_build_object('event', 'verification_' || new.verification_status, 'route', '/driver/verification')
      );
    end if;
  end if;

  return new;
end;
$$;
