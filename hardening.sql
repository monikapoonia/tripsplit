-- Run once in the Supabase SQL Editor (click "Run query" if it shows the destructive-operation warning).
-- 1. Money integrity enforced in the database: positive amounts, and shares must add up exactly.
alter table expenses add constraint amount_positive check (amount > 0);
create or replace function shares_sum(j jsonb) returns bigint language sql immutable as
$$ select coalesce(sum(value::bigint), 0) from jsonb_each_text(j) $$;
alter table expenses add constraint shares_match check (shares_sum(shares) = amount);
-- 2. Basic input limits.
alter table trips add constraint trip_name_len check (char_length(name) between 1 and 80);
alter table members add constraint member_name_len check (char_length(name) between 1 and 40);
-- 3. Photo bucket accepts images only, max 5 MB.
update storage.buckets set file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'] where id = 'photos';
