-- Phase 4.4 (user-approved 2026-11-18). Run after a backup, in one transaction, BEFORE starting
-- the new app version. Dev/CI get the same via `npm run db:push`.

BEGIN;

-- 4.4a / Q-41: minimum months between two annual leaves — organization setting, 0 = off (default)
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS leave_min_gap_months integer NOT NULL DEFAULT 0;

COMMIT;

-- Rollback:
--   ALTER TABLE organizations DROP COLUMN IF EXISTS leave_min_gap_months;

-- 4.4b / ХТХ 97.1 (LEAVE-003/007). FIRST the report:
--   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/holidays-4.4.ts
BEGIN;
-- Fixed law holidays (97.1, incl. Наадам 7/10 from the 2023 amendment) still missing from today up to 2030
INSERT INTO public_holidays (organization_id, holiday_date, name)
SELECT o.id, to_date(y || '-' || h.mmdd, 'YYYY-MM-DD'), h.name
FROM organizations o
CROSS JOIN generate_series(extract(year FROM (now() AT TIME ZONE 'Asia/Ulaanbaatar'))::int, 2030) AS y
CROSS JOIN (VALUES
  ('01-01', 'Шинэ жил'),
  ('03-08', 'Олон улсын эмэгтэйчүүдийн өдөр'),
  ('06-01', 'Хүүхдийн баяр'),
  ('07-10', 'Үндэсний их баяр наадам'),
  ('07-11', 'Үндэсний их баяр наадам'),
  ('07-12', 'Үндэсний их баяр наадам'),
  ('07-13', 'Үндэсний их баяр наадам'),
  ('07-14', 'Үндэсний их баяр наадам'),
  ('07-15', 'Үндэсний их баяр наадам'),
  ('11-26', 'Бүгд Найрамдах Улс тунхагласан өдөр'),
  ('12-29', 'Үндэсний эрх чөлөө, тусгаар тогтнолоо сэргээсний баярын өдөр')
) AS h(mmdd, name)
WHERE to_date(y || '-' || h.mmdd, 'YYYY-MM-DD') >= (now() AT TIME ZONE 'Asia/Ulaanbaatar')::date
ON CONFLICT (organization_id, holiday_date) DO NOTHING;
-- wrong seed label → the law's name (97.1.4)
UPDATE public_holidays SET name = 'Бурхан багшийн Их дүйчин өдөр' WHERE name = 'Их дэлхийн гэгээрэл';
COMMIT;
-- Then HR: /leave/requests → confirm approved leaves listed as moved; /leave/holidays → check the
-- future lunar holidays the report listed (old seed dates were unverified).

-- 4.4c / Q-53, SCHED-008: monthly schedule status + approval snapshot (user-approved schema)
BEGIN;
ALTER TABLE monthly_schedules ADD COLUMN IF NOT EXISTS status varchar(20) NOT NULL DEFAULT 'draft';
ALTER TABLE monthly_schedules ADD COLUMN IF NOT EXISTS approved_at timestamptz;
ALTER TABLE monthly_schedules ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE monthly_schedules ADD COLUMN IF NOT EXISTS locked_at timestamptz;
ALTER TABLE monthly_schedules ADD COLUMN IF NOT EXISTS locked_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE schedule_entries ADD COLUMN IF NOT EXISTS snap_start_time time;
ALTER TABLE schedule_entries ADD COLUMN IF NOT EXISTS snap_end_time time;
ALTER TABLE schedule_entries ADD COLUMN IF NOT EXISTS snap_work_hours double precision;
COMMIT;
-- Existing months stay 'draft' (no snapshot) — HR approves them going forward.
-- D-29: the catalog sync creates schedule:manage:unit (granted to nobody automatically):
--   npx tsx scripts/backfill-permissions.ts
