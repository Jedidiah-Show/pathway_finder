-- Ordered additive migration — Pathfinder 2.1 Phase 3 project evidence and reviews.

create table if not exists public.project_evidence (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  roadmap_id uuid not null references public.learner_roadmaps(id) on delete cascade,
  project_type text not null check (project_type in ('weekly','monthly','capstone','team')),
  project_id uuid not null,
  evidence_type text not null check (evidence_type in (
    'github_repository',
    'deployed_application',
    'document',
    'screenshot',
    'other'
  )),
  title text not null,
  description text,
  external_url text,
  storage_path text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  review_status text not null default 'pending' check (review_status in (
    'pending',
    'reviewed',
    'requires_improvement'
  )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_review_records (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  reviewer_id uuid references auth.users(id) on delete set null,
  project_type text not null check (project_type in ('weekly','monthly','capstone','team')),
  project_id uuid not null,
  review_status text not null check (review_status in (
    'submitted',
    'reviewed',
    'requires_improvement',
    'verified'
  )),
  strengths text,
  weaknesses text,
  blockers text,
  overall_feedback text,
  action_items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists project_evidence_learner_idx
  on public.project_evidence (learner_id, project_type, project_id);
create index if not exists project_review_records_project_idx
  on public.project_review_records (project_type, project_id, created_at desc);

alter table public.project_evidence enable row level security;
alter table public.project_review_records enable row level security;

drop policy if exists "Learners read own project evidence" on public.project_evidence;
create policy "Learners read own project evidence"
  on public.project_evidence for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.learners l
      where l.id = project_evidence.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Learners insert own project evidence" on public.project_evidence;
create policy "Learners insert own project evidence"
  on public.project_evidence for insert to authenticated
  with check (
    exists (
      select 1 from public.learners l
      where l.id = project_evidence.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Learners read own project reviews" on public.project_review_records;
create policy "Learners read own project reviews"
  on public.project_review_records for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.learners l
      where l.id = project_review_records.learner_id
        and l.auth_user_id = auth.uid()
    )
  );
