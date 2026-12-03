-- Ordered additive migration — Pathfinder 2.1 Phase 1 roadmap hierarchy.
-- Preserves existing learner_roadmaps JSON snapshots and 0001-0005 records.

create table if not exists public.roadmap_template_competencies (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.roadmap_templates(id) on delete cascade,
  name text not null,
  description text,
  evidence_requirements jsonb not null default '[]'::jsonb,
  sort_order integer not null default 1,
  unique (template_id, sort_order)
);

create table if not exists public.roadmap_template_monthly_outcomes (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.roadmap_templates(id) on delete cascade,
  month_number integer not null check (month_number >= 1),
  title text not null,
  description text,
  competencies jsonb not null default '[]'::jsonb,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  sort_order integer not null default 1,
  unique (template_id, month_number)
);

create table if not exists public.roadmap_template_monthly_projects (
  id uuid primary key default gen_random_uuid(),
  outcome_id uuid not null references public.roadmap_template_monthly_outcomes(id) on delete cascade,
  title text not null,
  description text,
  deliverables jsonb not null default '[]'::jsonb,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  estimated_hours numeric(8,2) not null default 0,
  sort_order integer not null default 1,
  unique (outcome_id, sort_order)
);

create table if not exists public.roadmap_template_weekly_objectives (
  id uuid primary key default gen_random_uuid(),
  outcome_id uuid not null references public.roadmap_template_monthly_outcomes(id) on delete cascade,
  week_number integer not null check (week_number >= 1),
  title text not null,
  description text,
  competencies jsonb not null default '[]'::jsonb,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  sort_order integer not null default 1,
  unique (outcome_id, week_number)
);

create table if not exists public.roadmap_template_weekly_projects (
  id uuid primary key default gen_random_uuid(),
  objective_id uuid not null references public.roadmap_template_weekly_objectives(id) on delete cascade,
  title text not null,
  description text,
  deliverables jsonb not null default '[]'::jsonb,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  sort_order integer not null default 1,
  unique (objective_id, sort_order)
);

create table if not exists public.roadmap_template_daily_activities (
  id uuid primary key default gen_random_uuid(),
  objective_id uuid not null references public.roadmap_template_weekly_objectives(id) on delete cascade,
  day_number integer not null check (day_number >= 1),
  title text not null,
  description text,
  purpose text,
  activity_type text not null check (activity_type in ('learn','practise','build','demonstrate','review')),
  resource_url text,
  estimated_minutes integer not null check (estimated_minutes >= 0),
  completion_criteria jsonb not null default '[]'::jsonb,
  evidence_requirements jsonb not null default '[]'::jsonb,
  sort_order integer not null default 1,
  unique (objective_id, day_number)
);

create table if not exists public.roadmap_template_capstones (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.roadmap_templates(id) on delete cascade,
  title text not null,
  problem_statement text,
  objectives jsonb not null default '[]'::jsonb,
  deliverables jsonb not null default '[]'::jsonb,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  evidence_requirements jsonb not null default '[]'::jsonb,
  unique (template_id)
);

create table if not exists public.roadmap_template_capstone_milestones (
  id uuid primary key default gen_random_uuid(),
  capstone_id uuid not null references public.roadmap_template_capstones(id) on delete cascade,
  milestone_number integer not null check (milestone_number >= 1),
  title text not null,
  description text,
  due_week integer,
  deliverables jsonb not null default '[]'::jsonb,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  sort_order integer not null default 1,
  unique (capstone_id, milestone_number)
);

alter table public.learner_roadmaps
  add column if not exists career_objective text,
  add column if not exists template_snapshot jsonb;

create index if not exists roadmap_template_monthly_template_idx
  on public.roadmap_template_monthly_outcomes (template_id, month_number);
create index if not exists roadmap_template_weekly_outcome_idx
  on public.roadmap_template_weekly_objectives (outcome_id, week_number);
create index if not exists roadmap_template_daily_objective_idx
  on public.roadmap_template_daily_activities (objective_id, day_number);

alter table public.roadmap_template_competencies enable row level security;
alter table public.roadmap_template_monthly_outcomes enable row level security;
alter table public.roadmap_template_monthly_projects enable row level security;
alter table public.roadmap_template_weekly_objectives enable row level security;
alter table public.roadmap_template_weekly_projects enable row level security;
alter table public.roadmap_template_daily_activities enable row level security;
alter table public.roadmap_template_capstones enable row level security;
alter table public.roadmap_template_capstone_milestones enable row level security;

create or replace view public.roadmap_template_hierarchy as
select
  t.id as template_id,
  t.pathway_id,
  t.title,
  t.description,
  t.target_experience_level,
  t.target_duration_weeks,
  t.version,
  t.status,
  coalesce(
    jsonb_agg(
      distinct jsonb_build_object(
        'id', m.id,
        'month_number', m.month_number,
        'title', m.title,
        'description', m.description,
        'competencies', m.competencies,
        'acceptance_criteria', m.acceptance_criteria
      )
    ) filter (where m.id is not null),
    '[]'::jsonb
  ) as monthly_outcomes
from public.roadmap_templates t
left join public.roadmap_template_monthly_outcomes m on m.template_id = t.id
group by t.id;

drop policy if exists "Learners read published competencies" on public.roadmap_template_competencies;
create policy "Learners read published competencies" on public.roadmap_template_competencies for select to authenticated
  using (exists (select 1 from public.roadmap_templates t where t.id=roadmap_template_competencies.template_id and (t.status='published' or public.is_admin())));
drop policy if exists "Admins manage roadmap competencies" on public.roadmap_template_competencies;
create policy "Admins manage roadmap competencies" on public.roadmap_template_competencies for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Learners read published monthly outcomes" on public.roadmap_template_monthly_outcomes;
create policy "Learners read published monthly outcomes" on public.roadmap_template_monthly_outcomes for select to authenticated
  using (exists (select 1 from public.roadmap_templates t where t.id=roadmap_template_monthly_outcomes.template_id and (t.status='published' or public.is_admin())));
drop policy if exists "Admins manage roadmap monthly outcomes" on public.roadmap_template_monthly_outcomes;
create policy "Admins manage roadmap monthly outcomes" on public.roadmap_template_monthly_outcomes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Learners read published monthly projects" on public.roadmap_template_monthly_projects;
create policy "Learners read published monthly projects" on public.roadmap_template_monthly_projects for select to authenticated
  using (exists (
    select 1 from public.roadmap_template_monthly_outcomes o
    join public.roadmap_templates t on t.id=o.template_id
    where o.id=roadmap_template_monthly_projects.outcome_id and (t.status='published' or public.is_admin())
  ));
drop policy if exists "Admins manage roadmap monthly projects" on public.roadmap_template_monthly_projects;
create policy "Admins manage roadmap monthly projects" on public.roadmap_template_monthly_projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Learners read published weekly objectives" on public.roadmap_template_weekly_objectives;
create policy "Learners read published weekly objectives" on public.roadmap_template_weekly_objectives for select to authenticated
  using (exists (
    select 1 from public.roadmap_template_monthly_outcomes o
    join public.roadmap_templates t on t.id=o.template_id
    where o.id=roadmap_template_weekly_objectives.outcome_id and (t.status='published' or public.is_admin())
  ));
drop policy if exists "Admins manage roadmap weekly objectives" on public.roadmap_template_weekly_objectives;
create policy "Admins manage roadmap weekly objectives" on public.roadmap_template_weekly_objectives for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Learners read published weekly projects" on public.roadmap_template_weekly_projects;
create policy "Learners read published weekly projects" on public.roadmap_template_weekly_projects for select to authenticated
  using (exists (
    select 1 from public.roadmap_template_weekly_objectives w
    join public.roadmap_template_monthly_outcomes o on o.id=w.outcome_id
    join public.roadmap_templates t on t.id=o.template_id
    where w.id=roadmap_template_weekly_projects.objective_id and (t.status='published' or public.is_admin())
  ));
drop policy if exists "Admins manage roadmap weekly projects" on public.roadmap_template_weekly_projects;
create policy "Admins manage roadmap weekly projects" on public.roadmap_template_weekly_projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Learners read published daily activities" on public.roadmap_template_daily_activities;
create policy "Learners read published daily activities" on public.roadmap_template_daily_activities for select to authenticated
  using (exists (
    select 1 from public.roadmap_template_weekly_objectives w
    join public.roadmap_template_monthly_outcomes o on o.id=w.outcome_id
    join public.roadmap_templates t on t.id=o.template_id
    where w.id=roadmap_template_daily_activities.objective_id and (t.status='published' or public.is_admin())
  ));
drop policy if exists "Admins manage roadmap daily activities" on public.roadmap_template_daily_activities;
create policy "Admins manage roadmap daily activities" on public.roadmap_template_daily_activities for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Learners read published capstones" on public.roadmap_template_capstones;
create policy "Learners read published capstones" on public.roadmap_template_capstones for select to authenticated
  using (exists (select 1 from public.roadmap_templates t where t.id=roadmap_template_capstones.template_id and (t.status='published' or public.is_admin())));
drop policy if exists "Admins manage roadmap capstones" on public.roadmap_template_capstones;
create policy "Admins manage roadmap capstones" on public.roadmap_template_capstones for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Learners read published capstone milestones" on public.roadmap_template_capstone_milestones;
create policy "Learners read published capstone milestones" on public.roadmap_template_capstone_milestones for select to authenticated
  using (exists (
    select 1 from public.roadmap_template_capstones c
    join public.roadmap_templates t on t.id=c.template_id
    where c.id=roadmap_template_capstone_milestones.capstone_id and (t.status='published' or public.is_admin())
  ));
drop policy if exists "Admins manage roadmap capstone milestones" on public.roadmap_template_capstone_milestones;
create policy "Admins manage roadmap capstone milestones" on public.roadmap_template_capstone_milestones for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
