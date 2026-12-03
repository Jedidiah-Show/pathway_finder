-- Ordered additive migration — Pathfinder 2.1 Phase 1 learner project records.

create table if not exists public.learner_monthly_projects (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  roadmap_id uuid not null references public.learner_roadmaps(id) on delete cascade,
  template_project_id uuid,
  month_number integer not null check (month_number >= 1),
  title text not null,
  description text,
  deliverables jsonb not null default '[]'::jsonb,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  status text not null default 'planned' check (status in ('planned','in_progress','submitted','completed','verified','requires_improvement')),
  start_date date,
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.learner_weekly_projects (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  roadmap_id uuid not null references public.learner_roadmaps(id) on delete cascade,
  monthly_project_id uuid references public.learner_monthly_projects(id) on delete set null,
  template_project_id uuid,
  week_number integer not null check (week_number >= 1),
  title text not null,
  description text,
  deliverables jsonb not null default '[]'::jsonb,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  status text not null default 'planned' check (status in ('planned','in_progress','submitted','completed','verified','requires_improvement')),
  start_date date,
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.learner_capstone_projects (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  roadmap_id uuid not null references public.learner_roadmaps(id) on delete cascade,
  template_capstone_id uuid,
  title text not null,
  problem_statement text,
  objectives jsonb not null default '[]'::jsonb,
  deliverables jsonb not null default '[]'::jsonb,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  evidence_requirements jsonb not null default '[]'::jsonb,
  status text not null default 'planned' check (status in ('planned','in_progress','submitted','completed','verified','requires_improvement')),
  start_date date,
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.learner_capstone_milestones (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  capstone_project_id uuid not null references public.learner_capstone_projects(id) on delete cascade,
  template_milestone_id uuid,
  milestone_number integer not null check (milestone_number >= 1),
  title text not null,
  description text,
  deliverables jsonb not null default '[]'::jsonb,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  status text not null default 'planned' check (status in ('planned','in_progress','submitted','completed','verified','requires_improvement')),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists learner_monthly_projects_learner_idx
  on public.learner_monthly_projects (learner_id, roadmap_id);
create index if not exists learner_weekly_projects_learner_idx
  on public.learner_weekly_projects (learner_id, roadmap_id, week_number);
create index if not exists learner_capstone_projects_learner_idx
  on public.learner_capstone_projects (learner_id, roadmap_id);

alter table public.learner_monthly_projects enable row level security;
alter table public.learner_weekly_projects enable row level security;
alter table public.learner_capstone_projects enable row level security;
alter table public.learner_capstone_milestones enable row level security;

drop policy if exists "Learners read own monthly projects" on public.learner_monthly_projects;
create policy "Learners read own monthly projects" on public.learner_monthly_projects for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.learners l where l.id=learner_monthly_projects.learner_id and l.auth_user_id=auth.uid()
  ));
drop policy if exists "Learners read own weekly projects" on public.learner_weekly_projects;
create policy "Learners read own weekly projects" on public.learner_weekly_projects for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.learners l where l.id=learner_weekly_projects.learner_id and l.auth_user_id=auth.uid()
  ));
drop policy if exists "Learners read own capstone projects" on public.learner_capstone_projects;
create policy "Learners read own capstone projects" on public.learner_capstone_projects for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.learners l where l.id=learner_capstone_projects.learner_id and l.auth_user_id=auth.uid()
  ));
drop policy if exists "Learners read own capstone milestones" on public.learner_capstone_milestones;
create policy "Learners read own capstone milestones" on public.learner_capstone_milestones for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.learners l where l.id=learner_capstone_milestones.learner_id and l.auth_user_id=auth.uid()
  ));

drop policy if exists "Admins manage learner projects" on public.learner_monthly_projects;
create policy "Admins manage learner projects" on public.learner_monthly_projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins manage learner weekly projects" on public.learner_weekly_projects;
create policy "Admins manage learner weekly projects" on public.learner_weekly_projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins manage learner capstones" on public.learner_capstone_projects;
create policy "Admins manage learner capstones" on public.learner_capstone_projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins manage learner capstone milestones" on public.learner_capstone_milestones;
create policy "Admins manage learner capstone milestones" on public.learner_capstone_milestones for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
