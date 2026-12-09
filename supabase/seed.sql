-- TODO: These coordinates are approximate placeholders. Replace them with the client's verified pickup-point coordinates.
insert into public.pickup_points (city, name, landmark, location) values
  ('Douala', 'Yassa', null, extensions.st_setsrid(extensions.st_makepoint(9.766, 4.006), 4326)::extensions.geography),
  ('Douala', 'Total Logbaba', null, extensions.st_setsrid(extensions.st_makepoint(9.758, 4.038), 4326)::extensions.geography),
  ('Douala', 'Carrefour Agip', null, extensions.st_setsrid(extensions.st_makepoint(9.721, 4.050), 4326)::extensions.geography),
  ('Douala', 'Akwa', null, extensions.st_setsrid(extensions.st_makepoint(9.694, 4.049), 4326)::extensions.geography),
  ('Douala', 'Bonamoussadi', null, extensions.st_setsrid(extensions.st_makepoint(9.735, 4.089), 4326)::extensions.geography),
  ('Yaoundé', 'Poste Centrale', null, extensions.st_setsrid(extensions.st_makepoint(11.518, 3.866), 4326)::extensions.geography),
  ('Yaoundé', 'Rond-point Nlongkak', null, extensions.st_setsrid(extensions.st_makepoint(11.516, 3.884), 4326)::extensions.geography),
  ('Yaoundé', 'Mvan', null, extensions.st_setsrid(extensions.st_makepoint(11.520, 3.832), 4326)::extensions.geography),
  ('Yaoundé', 'Nkolbisson', null, extensions.st_setsrid(extensions.st_makepoint(11.505, 3.866), 4326)::extensions.geography)
on conflict (city, name) do update
set location = excluded.location,
    updated_at = now();

insert into public.config (key, value) values
  ('price_per_seat_pro', '7000'::jsonb),
  ('partage_price_min', '5000'::jsonb),
  ('partage_price_max', '7000'::jsonb),
  ('commission_rate', '0.10'::jsonb),
  ('min_seats_pro', '3'::jsonb),
  ('cancel_hours_before', '3'::jsonb),
  ('whatsapp_number', to_jsonb('+237657057349'::text)),
  ('currency', to_jsonb('XAF'::text)),
  ('min_app_version', to_jsonb('1.0.0'::text)),
  ('latest_app_version', to_jsonb('1.0.0'::text)),
  ('apk_download_url', to_jsonb(''::text)),
  ('maintenance_message', to_jsonb(''::text))
on conflict (key) do update
set value = excluded.value,
    updated_at = now();
