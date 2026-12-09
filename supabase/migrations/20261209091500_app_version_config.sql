insert into public.config (key, value)
values
  ('min_app_version', '"1.0.0"'::jsonb),
  ('latest_app_version', '"1.0.0"'::jsonb),
  ('apk_download_url', '""'::jsonb),
  ('maintenance_message', '""'::jsonb)
on conflict (key) do nothing;
