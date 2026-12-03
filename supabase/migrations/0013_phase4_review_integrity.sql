-- Ordered additive migration — Phase 4 review integrity.
--
-- Prevent duplicate scheduled reviews for the same learner, review type and
-- explicit period. Application code also checks before insert; this index is
-- the authoritative race-safe guard. Non-scheduled reviews (null period) are
-- unaffected.
--
-- NOTE: if pre-existing duplicate scheduled reviews exist, remove or merge
-- them before applying; creating the unique index will otherwise fail.

create unique index if not exists reviews_scheduled_period_unique
  on public.reviews (learner_id, review_type, period_start, period_end)
  where period_start is not null and period_end is not null;
