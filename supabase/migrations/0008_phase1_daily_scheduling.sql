-- Ordered additive migration — Pathfinder 2.1 calendar-aware daily scheduling.

alter table public.learner_activities
  add column if not exists scheduled_date date,
  add column if not exists original_due_date date,
  add column if not exists priority integer not null default 2 check (priority between 1 and 3),
  add column if not exists dependency_activity_ids jsonb not null default '[]'::jsonb,
  add column if not exists blocked boolean not null default false,
  add column if not exists blocked_reason text;

create table if not exists public.learner_activity_reschedules (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.learner_activities(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  previous_scheduled_date date,
  scheduled_date date not null,
  reason text,
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists learner_activities_today_idx
  on public.learner_activities (learner_id, scheduled_date, status, priority);
create index if not exists learner_activity_reschedules_activity_idx
  on public.learner_activity_reschedules (activity_id, created_at desc);

alter table public.learner_activity_reschedules enable row level security;

drop policy if exists "Learners read own reschedules" on public.learner_activity_reschedules;
create policy "Learners read own reschedules"
  on public.learner_activity_reschedules for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.learners l
      where l.id = learner_activity_reschedules.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Learners create own reschedules" on public.learner_activity_reschedules;
create policy "Learners create own reschedules"
  on public.learner_activity_reschedules for insert to authenticated
  with check (
    exists (
      select 1 from public.learners l
      where l.id = learner_activity_reschedules.learner_id
        and l.auth_user_id = auth.uid()
    )
  );
