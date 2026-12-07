-- Step 8: vehicle categories, driver verification submission, and document rejection details.
alter table public.vehicles add column if not exists vehicle_type text not null default 'berline'
  check (vehicle_type in ('berline', 'minibus', 'pick_up', 'camion'));
alter table public.documents add column if not exists rejection_reason text;

-- The driver owns uploaded document content, but only an admin/trusted role may
-- change review decisions or their explanation.
create or replace function public.guard_document_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role') then
    return new;
  elsif public.is_admin() then
    if (to_jsonb(new) - array['status', 'reviewed_by', 'reviewed_at', 'rejection_reason', 'updated_at'])
       is distinct from (to_jsonb(old) - array['status', 'reviewed_by', 'reviewed_at', 'rejection_reason', 'updated_at']) then
      raise exception 'Administrators may only change document review fields';
    end if;
  elsif new.status is distinct from old.status
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at
     or new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'Drivers cannot change document review fields';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_document_review() from public, anon, authenticated;

-- Preserve the original protected rating/verification checks, while allowing a
-- reviewer to take a driver offline as part of refusing a previously valid profile.
create or replace function public.guard_driver_verification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role') then
    return new;
  elsif public.is_admin() then
    if (to_jsonb(new) - array['verification_status', 'rejection_reason', 'updated_at', 'is_online'])
       is distinct from (to_jsonb(old) - array['verification_status', 'rejection_reason', 'updated_at', 'is_online']) then
      raise exception 'Administrators may only change driver verification fields';
    end if;
    if new.is_online is distinct from old.is_online and new.is_online then
      raise exception 'An administrator may only take a driver offline';
    end if;
  elsif new.verification_status is distinct from old.verification_status
     or new.rejection_reason is distinct from old.rejection_reason
     or new.rating_avg is distinct from old.rating_avg
     or new.rating_count is distinct from old.rating_count then
    raise exception 'Drivers cannot change their own verification status';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_driver_verification() from public, anon, authenticated;

create or replace function public.guard_driver_online_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_online and new.verification_status <> 'valide' then
    if tg_op = 'UPDATE' and new.verification_status is distinct from old.verification_status then
      new.is_online := false;
    else
      raise exception 'La vérification du compte doit être validée avant le passage en ligne.';
    end if;
  end if;
  return new;
end;
$$;
create trigger driver_profiles_guard_online
before insert or update of is_online, verification_status on public.driver_profiles
for each row execute function public.guard_driver_online_status();
revoke all on function public.guard_driver_online_status() from public, anon, authenticated;

create or replace function public.submit_verification()
returns public.driver_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  driver_row public.driver_profiles%rowtype;
  vehicle_row public.vehicles%rowtype;
  missing_items text[] := array[]::text[];
  missing_documents text;
begin
  if caller_id is null then
    raise exception 'Connexion requise.' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles p where p.id = caller_id and p.is_driver) then
    raise exception 'Votre compte conducteur n’est pas activé.';
  end if;

  select * into driver_row from public.driver_profiles where user_id = caller_id for update;
  if not found then raise exception 'Profil conducteur introuvable.'; end if;
  select * into vehicle_row from public.vehicles v where v.driver_id = caller_id order by v.created_at desc limit 1;
  if not found then
    missing_items := array_append(missing_items, 'Véhicule');
  elsif 'cargo'::public.service_type = any(driver_row.services) and vehicle_row.vehicle_type not in ('pick_up', 'camion') then
    missing_items := array_append(missing_items, 'Véhicule adapté au service Cargo (pick-up ou camion)');
  end if;

  select string_agg(required.label, ', ' order by required.label) into missing_documents
  from (values
    ('permis'::public.doc_type, 'Permis de conduire valide'),
    ('carte_grise'::public.doc_type, 'Carte grise du véhicule'),
    ('assurance'::public.doc_type, 'Assurance en cours de validité'),
    ('visite_technique'::public.doc_type, 'Visite technique valide'),
    ('piece_identite'::public.doc_type, 'Pièce d’identité'),
    ('photo'::public.doc_type, 'Photo de vous')
  ) as required(doc_type, label)
  where not exists (
    select 1 from public.documents d
    where d.driver_id = caller_id and d.doc_type = required.doc_type
      and exists (select 1 from storage.objects o where o.bucket_id = 'driver-documents' and o.name = d.storage_path)
  );
  if missing_documents is not null then missing_items := array_append(missing_items, missing_documents); end if;

  if cardinality(missing_items) > 0 then
    raise exception 'Éléments à compléter : %', array_to_string(missing_items, ', ');
  end if;
  if driver_row.verification_status = 'valide' then
    raise exception 'Votre compte est déjà vérifié.';
  end if;
  update public.documents set status = 'en_verification', reviewed_by = null, reviewed_at = null,
    rejection_reason = null, updated_at = now()
  where driver_id = caller_id and status in ('non_soumis', 'refuse');
  update public.driver_profiles set verification_status = 'en_verification', rejection_reason = null, updated_at = now()
  where user_id = caller_id returning * into driver_row;
  return driver_row;
end;
$$;
revoke all on function public.submit_verification() from public, anon;
grant execute on function public.submit_verification() to authenticated;

insert into public.config(key, value)
values ('require_verification_for_partage', 'true'::jsonb)
on conflict (key) do nothing;

update storage.buckets set file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','application/pdf']::text[]
where id = 'driver-documents';
update storage.buckets set file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png']::text[]
where id = 'vehicle-photos';
