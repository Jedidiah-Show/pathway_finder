-- Ordered additive migration — Milestone 3/4 execution normalization.

create table if not exists public.learner_activities (
  id uuid primary key default gen_random_uuid(),
  roadmap_id uuid not null references public.learner_roadmaps(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  milestone_id text not null,
  external_activity_id text not null,
  title text not null,
  description text,
  activity_type text not null check (activity_type in ('learn','practise','build','demonstrate','review')),
  resource_url text,
  estimated_minutes integer not null default 0 check (estimated_minutes >= 0),
  due_date date,
  completion_criteria jsonb not null default '[]'::jsonb,
  status text not null default 'not_started' check (status in ('not_started','in_progress','submitted','completed','verified','needs_revision','rescheduled')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (roadmap_id, external_activity_id)
);

create table if not exists public.learner_activity_history (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.learner_activities(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  previous_status text,
  status text not null,
  changed_by uuid references auth.users(id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.daily_execution_logs (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  activity_id uuid references public.learner_activities(id) on delete set null,
  execution_date date not null default current_date,
  time_spent_minutes integer not null default 0 check (time_spent_minutes >= 0),
  work_summary text,
  blockers text,
  evidence_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.learner_activities add column if not exists sort_order integer not null default 1;
create index if not exists learner_activities_learner_idx on public.learner_activities (learner_id, status);
create index if not exists learner_activities_roadmap_idx on public.learner_activities (roadmap_id);
create index if not exists daily_execution_learner_date_idx on public.daily_execution_logs (learner_id, execution_date desc);

alter table public.learner_activities enable row level security;
alter table public.learner_activity_history enable row level security;
alter table public.daily_execution_logs enable row level security;

drop policy if exists "Learners read own activities" on public.learner_activities;
create policy "Learners read own activities" on public.learner_activities for select to authenticated using (
  public.is_admin() or exists (select 1 from public.learners l where l.id=learner_activities.learner_id and l.auth_user_id=auth.uid())
);
drop policy if exists "Learners update own activities" on public.learner_activities;
create policy "Learners update own activities" on public.learner_activities for update to authenticated using (
  exists (select 1 from public.learners l where l.id=learner_activities.learner_id and l.auth_user_id=auth.uid())
) with check (
  exists (select 1 from public.learners l where l.id=learner_activities.learner_id and l.auth_user_id=auth.uid())
);
drop policy if exists "Admins manage learner activities" on public.learner_activities;
create policy "Admins manage learner activities" on public.learner_activities for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Learners read own activity history" on public.learner_activity_history;
create policy "Learners read own activity history" on public.learner_activity_history for select to authenticated using (
  public.is_admin() or exists (select 1 from public.learners l where l.id=learner_activity_history.learner_id and l.auth_user_id=auth.uid())
);
drop policy if exists "Learners create own activity history" on public.learner_activity_history;
create policy "Learners create own activity history" on public.learner_activity_history for insert to authenticated with check (
  exists (select 1 from public.learners l where l.id=learner_activity_history.learner_id and l.auth_user_id=auth.uid())
);

drop policy if exists "Learners manage own daily logs" on public.daily_execution_logs;
create policy "Learners manage own daily logs" on public.daily_execution_logs for all to authenticated using (
  exists (select 1 from public.learners l where l.id=daily_execution_logs.learner_id and l.auth_user_id=auth.uid())
) with check (
  exists (select 1 from public.learners l where l.id=daily_execution_logs.learner_id and l.auth_user_id=auth.uid())
);
