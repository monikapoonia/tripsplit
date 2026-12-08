-- Run once in Supabase SQL Editor (extras: map, AI suggestions, photos)
alter table stops add column if not exists lat float8, add column if not exists lng float8, add column if not exists suggest text;
create table if not exists photos(id uuid primary key default gen_random_uuid(),trip_id uuid references trips on delete cascade,url text,path text,uploader uuid,caption text,created_at timestamptz default now());
alter table photos enable row level security;
create policy open_photos on photos for all using(true) with check(true);
alter publication supabase_realtime add table photos;
insert into storage.buckets(id,name,public) values('photos','photos',true) on conflict do nothing;
create policy "photos read" on storage.objects for select using(bucket_id='photos');
create policy "photos add" on storage.objects for insert with check(bucket_id='photos');
create policy "photos del" on storage.objects for delete using(bucket_id='photos');
grant all on all tables in schema public to anon, authenticated;
