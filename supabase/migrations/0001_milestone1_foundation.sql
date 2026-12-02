-- Ordered additive migration — Milestone 1 foundation (Pathfinder 2.0).
-- Safe to re-run. Prerequisites: public.is_admin(), public.learners, public.submissions,
-- public.pathways, public.learner_roadmaps, auth.users.

-- Audit history (Pathfinder 2.0)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
alter table public.audit_logs enable row level security;
drop policy if exists "Admins can read audit logs" on public.audit_logs;
create policy "Admins can read audit logs" on public.audit_logs for select to authenticated using (public.is_admin());
drop policy if exists "Admins can insert audit logs" on public.audit_logs;
create policy "Admins can insert audit logs" on public.audit_logs for insert to authenticated with check (public.is_admin());

-- Cohorts --------------------------------------------------------------------
create table if not exists public.cohorts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  start_date date,
  end_date date,
  status text not null default 'active' check (status in ('planned', 'active', 'completed', 'archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.cohorts enable row level security;
drop policy if exists "Members can read own cohorts" on public.cohorts;
create policy "Members can read own cohorts" on public.cohorts for select to authenticated
  using (public.is_admin() or exists (select 1 from public.cohort_memberships m where m.cohort_id = cohorts.id and m.auth_user_id = auth.uid() and m.status = 'active'));
drop policy if exists "Admins can manage cohorts" on public.cohorts;
create policy "Admins can manage cohorts" on public.cohorts for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Cohort memberships ---------------------------------------------------------
create table if not exists public.cohort_memberships (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  learner_id uuid references public.learners(id) on delete set null,
  role text not null default 'learner' check (role in ('learner', 'mentor', 'administrator')),
  status text not null default 'active' check (status in ('active', 'inactive')),
  joined_at timestamptz not null default now()
);
create index if not exists cohort_memberships_cohort_idx on public.cohort_memberships (cohort_id, status);
create index if not exists cohort_memberships_auth_idx on public.cohort_memberships (auth_user_id, status);
create unique index if not exists cohort_memberships_unique_active
  on public.cohort_memberships (cohort_id, auth_user_id, role) where status = 'active';
alter table public.cohort_memberships enable row level security;
drop policy if exists "Members can read own memberships" on public.cohort_memberships;
create policy "Members can read own memberships" on public.cohort_memberships for select to authenticated
  using (public.is_admin() or auth_user_id = auth.uid() or exists (select 1 from public.cohort_memberships m where m.cohort_id = cohort_memberships.cohort_id and m.auth_user_id = auth.uid() and m.status = 'active'));
drop policy if exists "Admins can manage memberships" on public.cohort_memberships;
create policy "Admins can manage memberships" on public.cohort_memberships for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Learner pathway selection / confirmation ----------------------------------
create table if not exists public.learner_pathways (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  cohort_id uuid references public.cohorts(id) on delete set null,
  pathway_id text not null references public.pathways(id),
  selection_source text not null check (selection_source in ('assessment_recommendation', 'learner_selection', 'administrator_assignment')),
  selection_reason text,
  status text not null default 'confirmed' check (status in ('confirmed', 'changed', 'superseded')),
  assigned_by uuid references auth.users(id) on delete set null,
  selected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists learner_pathways_learner_idx on public.learner_pathways (learner_id, status);
alter table public.learner_pathways enable row level security;
drop policy if exists "Learners can read own pathways" on public.learner_pathways;
create policy "Learners can read own pathways" on public.learner_pathways for select to authenticated
  using (public.is_admin() or exists (select 1 from public.learners l where l.id = learner_pathways.learner_id and l.auth_user_id = auth.uid()));
drop policy if exists "Learners can insert own confirmation" on public.learner_pathways;
create policy "Learners can insert own confirmation" on public.learner_pathways for insert to authenticated
  with check (exists (select 1 from public.learners l where l.id = learner_pathways.learner_id and l.auth_user_id = auth.uid()));
drop policy if exists "Admins can manage learner pathways" on public.learner_pathways;
create policy "Admins can manage learner pathways" on public.learner_pathways for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Assessment result claims ----------------------------------------------------
create table if not exists public.assessment_result_claims (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  unique (submission_id)
);
create index if not exists assessment_result_claims_learner_idx
  on public.assessment_result_claims (learner_id, claimed_at desc);
alter table public.assessment_result_claims enable row level security;
drop policy if exists "Learners can read own assessment claims" on public.assessment_result_claims;
create policy "Learners can read own assessment claims"
  on public.assessment_result_claims for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.learners l
    where l.id = assessment_result_claims.learner_id
      and l.auth_user_id = auth.uid()
  ));
