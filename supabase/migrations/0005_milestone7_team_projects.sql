-- Ordered additive migration — Milestone 7 team collaboration.

create table if not exists public.team_projects (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid references public.cohorts(id) on delete set null,
  title text not null check (char_length(trim(title)) between 2 and 150),
  description text,
  objectives text,
  status text not null default 'planned' check (status in ('planned','active','completed','archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.team_project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.team_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  responsibility text,
  joined_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create table if not exists public.team_project_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.team_projects(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 150),
  description text,
  due_date date,
  status text not null default 'planned' check (status in ('planned','in_progress','completed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists team_projects_cohort_idx on public.team_projects (cohort_id, status);
create index if not exists team_project_members_project_idx on public.team_project_members (project_id);
create index if not exists team_project_milestones_project_idx on public.team_project_milestones (project_id, due_date);

alter table public.team_projects enable row level security;
alter table public.team_project_members enable row level security;
alter table public.team_project_milestones enable row level security;

drop policy if exists "Project members read team projects" on public.team_projects;
create policy "Project members read team projects" on public.team_projects for select to authenticated using (
  public.is_admin()
  or exists (
    select 1 from public.team_project_members m
    where m.project_id = team_projects.id and m.user_id = auth.uid()
  )
);

drop policy if exists "Admins manage team projects" on public.team_projects;
create policy "Admins manage team projects" on public.team_projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Project members read memberships" on public.team_project_members;
create policy "Project members read memberships" on public.team_project_members for select to authenticated using (
  public.is_admin()
  or exists (
    select 1 from public.team_project_members m
    where m.project_id = team_project_members.project_id and m.user_id = auth.uid()
  )
);

drop policy if exists "Admins manage project memberships" on public.team_project_members;
create policy "Admins manage project memberships" on public.team_project_members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Project members read milestones" on public.team_project_milestones;
create policy "Project members read milestones" on public.team_project_milestones for select to authenticated using (
  public.is_admin()
  or exists (
    select 1 from public.team_project_members m
    where m.project_id = team_project_milestones.project_id and m.user_id = auth.uid()
  )
);

drop policy if exists "Admins manage project milestones" on public.team_project_milestones;
create policy "Admins manage project milestones" on public.team_project_milestones for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
