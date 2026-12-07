-- Step 6: retain the passenger's free-form place label alongside its matched city.
alter table public.requests
  add column if not exists destination_label text;
