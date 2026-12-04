-- Kebun Cili: the daily drip and polybag forms.
--   Daily drip also records how many minutes the drip ran, and a remark.
--   A polybag check can measure up to 5 polybags: each one's EC / pH goes in
--   "samples", and ec / ph hold the average (used by the charts).
-- Run in Supabase → SQL Editor. Safe to re-run. Existing readings are not changed.

alter table public.drip_readings add column if not exists minutes numeric;
alter table public.drip_readings add column if not exists notes text;
alter table public.drip_readings add column if not exists samples jsonb;

alter table public.drip_readings drop constraint if exists drip_readings_minutes_check;
alter table public.drip_readings add constraint drip_readings_minutes_check check (minutes > 0);

-- A drip record may have only the minutes.
alter table public.drip_readings drop constraint if exists drip_readings_check;
alter table public.drip_readings add constraint drip_readings_check
  check (ec is not null or ph is not null or litres is not null or minutes is not null);
