create table trips(id uuid primary key default gen_random_uuid(),name text,origin text,destination text,start_date date,end_date date,currency text default 'INR',code text unique,closed boolean default false);
create table members(id uuid primary key default gen_random_uuid(),trip_id uuid references trips on delete cascade,name text,role text default 'member',joined_at timestamptz default now(),left_at timestamptz);
create table stops(id uuid primary key default gen_random_uuid(),trip_id uuid references trips on delete cascade,name text,pos float8,arrive timestamp,depart timestamp,stay_hours numeric,notes text,mode text default 'car');
create table expenses(id uuid primary key default gen_random_uuid(),trip_id uuid references trips on delete cascade,title text,amount bigint,category text,date date,paid_by uuid,shares jsonb,fixed boolean default false);
do $$ declare t text; begin foreach t in array array['trips','members','stops','expenses'] loop
execute format('alter table %I enable row level security',t);
execute format('create policy open_%1$s on %1$I for all using(true) with check(true)',t);
execute format('alter publication supabase_realtime add table %I',t); end loop; end $$;
