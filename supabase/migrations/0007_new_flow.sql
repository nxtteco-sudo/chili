-- Kebun Cili: the new way of logging (Main Supplies + 5 Records). Run once in
-- Supabase → SQL Editor. Safe to re-run. Nothing is deleted: old tables
-- (batches, varieties, problem_updates) stay but the app no longer uses them.
--
-- Main Supplies: products now have 4 categories.
--   racun          Racun serangga (pesticide), sprayed
--   foliar         Foliar, sprayed together with racun
--   baja_tambahan  Extra fertilizer, mixed into Baja A
--   baja_ab        Baja AB, bought in sets. 1 set = A 14 kg + B 14 kg.
--
-- Records:
--   activities type 'stock_ab'  A and B each mixed in a 140 L stock tank (+ Baja Tambahan into A)
--   activities type 'spray'     Racun + Foliar: several products mixed with water and sprayed
--   drip_readings kind 'drip'   Daily drip: litres, time, EC, pH
--   drip_readings kind 'polybag' Morning / evening EC and pH at the polybag
--   problems                    Photo, what's wrong, and dad's solution

begin;

-- ── Products: 4 categories ─────────────────────────────────────────────────
alter table public.products drop constraint if exists products_category_check;
update public.products set category = 'racun' where category = 'pesticide';
update public.products set category = 'baja_ab' where category = 'fertilizer' and name ~* '\mab\M';
update public.products set category = 'foliar' where category = 'fertilizer';
alter table public.products add constraint products_category_check
  check (category in ('racun', 'foliar', 'baja_tambahan', 'baja_ab'));

-- Baja AB is counted in sets. The one AB purchase so far ("BAJA AB 14KG SET 25SET")
-- was saved as 14 kg x 25 = 350 kg, which is 25 sets.
update public.purchases set quantity = round(quantity / 14, 3), unit = 'set'
where unit = 'kg' and product_id in (select id from public.products where category = 'baja_ab');
update public.products set unit = 'set' where category = 'baja_ab';

-- ── Activities: 'spray' (Racun + Foliar) and 'stock_ab' ────────────────────
alter table public.activities drop constraint if exists activities_type_check;

-- Old single-product spray → list of products + total water.
update public.activities
set details = jsonb_strip_nulls(jsonb_build_object(
  'items', jsonb_build_array(jsonb_build_object(
    'productId', details->>'productId',
    'quantity', (details->>'totalQty')::numeric,
    'unit', details->>'doseUnit')),
  'waterL', (details->>'tankSizeL')::numeric * (details->>'tanks')::numeric,
  'target', nullif(details->>'target', ''),
  'safeHarvestOn', details->>'safeHarvestOn'))
where type = 'spray' and details ? 'productId';

-- Old "other baja" → a Racun + Foliar record with that one product.
update public.activities
set type = 'spray',
    details = jsonb_build_object(
      'items', jsonb_build_array(jsonb_build_object(
        'productId', details->>'productId',
        'quantity', (details->>'quantity')::numeric,
        'unit', details->>'unit')),
      'safeHarvestOn', (occurred_at at time zone 'Asia/Kuala_Lumpur')::date::text)
where type = 'fertilizer';

-- Old AB tank mix → Stock AB.
update public.activities
set type = 'stock_ab',
    details = jsonb_build_object(
      'aKg', (details->>'aAmount')::numeric,
      'bKg', (details->>'bAmount')::numeric,
      'waterL', (details->>'waterL')::numeric,
      'extras', coalesce(details->'additives', '[]'::jsonb))
where type = 'tank_mix';

alter table public.activities add constraint activities_type_check
  check (type in ('spray', 'stock_ab'));

-- ── Readings: daily drip and polybag ───────────────────────────────────────
alter table public.drip_readings add column if not exists kind text not null default 'drip';
alter table public.drip_readings add column if not exists litres numeric;
alter table public.drip_readings add column if not exists period text;
alter table public.drip_readings drop constraint if exists drip_readings_kind_check;
alter table public.drip_readings add constraint drip_readings_kind_check check (kind in ('drip', 'polybag'));
alter table public.drip_readings drop constraint if exists drip_readings_litres_check;
alter table public.drip_readings add constraint drip_readings_litres_check check (litres > 0);
alter table public.drip_readings drop constraint if exists drip_readings_period_check;
alter table public.drip_readings add constraint drip_readings_period_check check (period in ('morning', 'evening'));
-- A drip record may have only the litres.
alter table public.drip_readings drop constraint if exists drip_readings_check;
alter table public.drip_readings add constraint drip_readings_check check (ec is not null or ph is not null or litres is not null);

-- ── Problems: photo, what's wrong, the solution ────────────────────────────
alter table public.problems add column if not exists solution text;
alter table public.problems add column if not exists raw_message text;
alter table public.problems alter column affected_part set default 'whole plant';
alter table public.problems alter column severity set default 'medium';
alter table public.problems alter column cause_kind set default 'unknown';

commit;
