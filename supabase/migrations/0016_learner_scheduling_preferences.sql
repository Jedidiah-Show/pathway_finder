-- Ordered additive migration — per-learner calendar scheduling preferences.
-- No data loss; defaults preserve existing scheduling.

create table if not exists public.learner_preferences (
  learner_id uuid primary key references public.learners(id) on delete cascade,
  timezone text not null default 'UTC',
  available_minutes_per_day integer not null default 240 check (available_minutes_per_day > 0 and available_minutes_per_day <= 1440),
  available_days jsonb not null default '[0,1,2,3,4,5,6]'::jsonb, -- weekday numbers, 0=Sunday
  preferred_start_time time not null default '09:00',
  preferred_end_time time not null default '17:00',
  daily_reminder_time time,   -- scheduler reminder preference (informational)
  end_of_day_reminder_time time,
  weekly_review_day integer check (weekly_review_day between 0 and 6),
  weekly_review_time time,
  monthly_review_day integer check (monthly_review_day between 1 and 28),
  monthly_review_time time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.learner_preferences enable row level security;

drop policy if exists "Learners read own preferences" on public.learner_preferences;
create policy "Learners read own preferences"
  on public.learner_preferences for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.learners l where l.id=learner_preferences.learner_id and l.auth_user_id=auth.uid()
  ));

drop policy if exists "Learners manage own preferences" on public.learner_preferences;
create policy "Learners manage own preferences"
  on public.learner_preferences for all to authenticated
  using (exists (select 1 from public.learners l where l.id=learner_preferences.learner_id and l.auth_user_id=auth.uid()))
  with check (exists (select 1 from public.learners l where l.id=learner_preferences.learner_id and l.auth_user_id=auth.uid()));
