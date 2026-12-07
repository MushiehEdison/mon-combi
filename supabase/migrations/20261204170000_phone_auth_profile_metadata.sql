-- Phone auth has no auth.users.email value; retain optional contact email from signup metadata.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    new.phone,
    coalesce(new.email, new.raw_user_meta_data ->> 'email'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    phone = excluded.phone,
    email = excluded.email,
    avatar_url = excluded.avatar_url;
  return new;
end;
$$;
