-- Ordered additive migration — Milestone 2 roadmap templates.
-- Safe to re-run. This is additive and preserves existing learner roadmap snapshots.

create table if not exists public.roadmap_templates (
  id uuid primary key default gen_random_uuid(),
  pathway_id text not null references public.pathways(id),
  title text not null,
  description text,
  target_experience_level text not null,
  target_duration_weeks integer not null default 8 check (target_duration_weeks between 1 and 52),
  version integer not null default 1 check (version > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pathway_id, target_experience_level, target_duration_weeks, version)
);

create table if not exists public.roadmap_template_milestones (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.roadmap_templates(id) on delete cascade,
  title text not null,
  description text,
  period_type text not null check (period_type in ('programme', 'monthly', 'weekly')),
  period_number integer not null default 1,
  objectives jsonb not null default '[]'::jsonb,
  expected_outcomes jsonb not null default '[]'::jsonb,
  completion_criteria jsonb not null default '[]'::jsonb,
  estimated_hours numeric(8,2) not null default 0,
  sort_order integer not null default 1,
  unique (template_id, sort_order)
);

create table if not exists public.roadmap_template_activities (
  id uuid primary key default gen_random_uuid(),
  milestone_id uuid not null references public.roadmap_template_milestones(id) on delete cascade,
  title text not null,
  description text,
  activity_type text not null check (activity_type in ('learn', 'practise', 'build', 'demonstrate', 'review')),
  resource_url text,
  estimated_minutes integer not null default 0 check (estimated_minutes >= 0),
  required boolean not null default true,
  completion_criteria jsonb not null default '[]'::jsonb,
  sort_order integer not null default 1,
  unique (milestone_id, sort_order)
);

alter table public.learner_roadmaps
  add column if not exists template_id uuid references public.roadmap_templates(id) on delete set null,
  add column if not exists template_version integer,
  add column if not exists start_date date,
  add column if not exists target_end_date date,
  add column if not exists cohort_id uuid references public.cohorts(id) on delete set null;

create index if not exists roadmap_templates_pathway_status_idx
  on public.roadmap_templates (pathway_id, status, version desc);
create index if not exists learner_roadmaps_template_idx
  on public.learner_roadmaps (template_id, template_version);

alter table public.roadmap_templates enable row level security;
alter table public.roadmap_template_milestones enable row level security;
alter table public.roadmap_template_activities enable row level security;

drop policy if exists "Learners can read published roadmap templates" on public.roadmap_templates;
create policy "Learners can read published roadmap templates"
  on public.roadmap_templates for select to authenticated
  using (status = 'published' or public.is_admin());

drop policy if exists "Admins can manage roadmap templates" on public.roadmap_templates;
create policy "Admins can manage roadmap templates"
  on public.roadmap_templates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Learners can read published template milestones" on public.roadmap_template_milestones;
create policy "Learners can read published template milestones"
  on public.roadmap_template_milestones for select to authenticated
  using (exists (
    select 1 from public.roadmap_templates t
    where t.id = roadmap_template_milestones.template_id
      and (t.status = 'published' or public.is_admin())
  ));

drop policy if exists "Admins can manage template milestones" on public.roadmap_template_milestones;
create policy "Admins can manage template milestones"
  on public.roadmap_template_milestones for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Learners can read published template activities" on public.roadmap_template_activities;
create policy "Learners can read published template activities"
  on public.roadmap_template_activities for select to authenticated
  using (exists (
    select 1 from public.roadmap_template_milestones m
    join public.roadmap_templates t on t.id = m.template_id
    where m.id = roadmap_template_activities.milestone_id
      and (t.status = 'published' or public.is_admin())
  ));

drop policy if exists "Admins can manage template activities" on public.roadmap_template_activities;
create policy "Admins can manage template activities"
  on public.roadmap_template_activities for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
