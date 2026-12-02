-- Pending additive migrations (apply once in Supabase dashboard -> SQL Editor).
-- Safe to re-run; prerequisites (is_admin, learners, pathways) are already applied.

-- Activity evidence (Pathfinder 2.0 — Milestone 4)
-- Evidence links external proof (repository URL, deployed app, document) to
-- daily execution activities. External URLs only — no course content hosting.
create table if not exists public.activity_evidence (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  activity_id text not null,
  evidence_type text not null check (evidence_type in (
    'github_repository',
    'deployed_application',
    'document',
    'screenshot',
    'other'
  )),
  title text not null,
  description text,
  external_url text not null check (char_length(external_url) between 1 and 500),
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

create index if not exists activity_evidence_learner_id_idx
  on public.activity_evidence (learner_id);

create index if not exists activity_evidence_activity_id_idx
  on public.activity_evidence (activity_id);

alter table public.activity_evidence enable row level security;

drop policy if exists "Learners can read own evidence" on public.activity_evidence;
create policy "Learners can read own evidence"
  on public.activity_evidence for select
  to authenticated
  using (
    exists (
      select 1 from public.learners l
      where l.id = activity_evidence.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Learners can insert own evidence" on public.activity_evidence;
create policy "Learners can insert own evidence"
  on public.activity_evidence for insert
  to authenticated
  with check (
    exists (
      select 1 from public.learners l
      where l.id = activity_evidence.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Admins can read all evidence" on public.activity_evidence;
create policy "Admins can read all evidence"
  on public.activity_evidence for select
  to authenticated
  using (public.is_admin());

-- Learning journal (Pathfinder 2.0 — Milestone 4)
-- Daily reflection / practice record tied to a learner (and optionally a day's
-- activity). Private by default — per Goal D: "Learners can access their own
-- private journals."
create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  activity_id text,
  entry_date date not null default current_date,
  what_i_learned text,
  what_i_practised text,
  what_i_built text,
  challenges text,
  resolution text,
  next_steps text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists journal_entries_learner_id_idx
  on public.journal_entries (learner_id, entry_date desc);

alter table public.journal_entries enable row level security;

drop policy if exists "Learners can read own journal" on public.journal_entries;
create policy "Learners can read own journal"
  on public.journal_entries for select
  to authenticated
  using (
    exists (
      select 1 from public.learners l
      where l.id = journal_entries.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Learners can insert own journal" on public.journal_entries;
create policy "Learners can insert own journal"
  on public.journal_entries for insert
  to authenticated
  with check (
    exists (
      select 1 from public.learners l
      where l.id = journal_entries.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Learners can update own journal" on public.journal_entries;
create policy "Learners can update own journal"
  on public.journal_entries for update
  to authenticated
  using (
    exists (
      select 1 from public.learners l
      where l.id = journal_entries.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Admins can read all journal entries" on public.journal_entries;
create policy "Admins can read all journal entries"
  on public.journal_entries for select
  to authenticated
  using (public.is_admin());

-- Reviews (Pathfinder 2.0 — Milestone 5)
-- Structured learner self-reviews (daily/weekly/monthly) that reference actual
-- work and evidence. Historical evaluations are preserved; reviews are never
-- overwritten by subsequent evaluations.
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  activity_id text,
  review_type text not null check (review_type in (
    'daily_self_review',
    'weekly_self_review',
    'weekly_mentor_review',
    'monthly_review',
    'midpoint_review',
    'final_review',
    'peer_review'
  )),
  period_start date,
  period_end date,
  review_data jsonb not null default '{}'::jsonb,
  strengths text,
  weaknesses text,
  blockers text,
  action_items text,
  overall_feedback text,
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  reviewer_id uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reviews_learner_id_idx
  on public.reviews (learner_id, created_at desc);

alter table public.reviews enable row level security;

drop policy if exists "Learners can read own reviews" on public.reviews;
create policy "Learners can read own reviews"
  on public.reviews for select
  to authenticated
  using (
    exists (
      select 1 from public.learners l
      where l.id = reviews.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Learners can insert own reviews" on public.reviews;
create policy "Learners can insert own reviews"
  on public.reviews for insert
  to authenticated
  with check (
    exists (
      select 1 from public.learners l
      where l.id = reviews.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Learners can update own draft reviews" on public.reviews;
create policy "Learners can update own draft reviews"
  on public.reviews for update
  to authenticated
  using (
    exists (
      select 1 from public.learners l
      where l.id = reviews.learner_id
        and l.auth_user_id = auth.uid()
    ) and status = 'draft'
  );

drop policy if exists "Admins can read all reviews" on public.reviews;
create policy "Admins can read all reviews"
  on public.reviews for select
  to authenticated
  using (public.is_admin());

-- Mentor assignments (Pathfinder 2.0 — Milestone 6)
-- Links a mentor (Auth user) to one or more learners within a cohort.
-- Mentors can monitor their assigned learners' progress and reviews.
create table if not exists public.mentor_assignments (
  id uuid primary key default gen_random_uuid(),
  cohort_id text,
  mentor_id uuid not null references auth.users(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'inactive')),
  assigned_at timestamptz not null default now(),
  assigned_by uuid references auth.users(id)
);

create index if not exists mentor_assignments_mentor_id_idx
  on public.mentor_assignments (mentor_id, status);

create index if not exists mentor_assignments_learner_id_idx
  on public.mentor_assignments (learner_id, status);

alter table public.mentor_assignments enable row level security;

drop policy if exists "Mentors can read own assignments" on public.mentor_assignments;
create policy "Mentors can read own assignments"
  on public.mentor_assignments for select
  to authenticated
  using (
    exists (
      select 1 from public.learners l
      where l.id = mentor_assignments.learner_id
        and l.auth_user_id = auth.uid()
    )
    or mentor_id = auth.uid()
  );

drop policy if exists "Admins can manage mentor assignments" on public.mentor_assignments;
create policy "Admins can manage mentor assignments"
  on public.mentor_assignments for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Peer collaboration (Pathfinder 2.0 — Milestone 7)
-- Asynchronous discussions scoped to a cohort and/or pathway, with comments.
-- Private should be the default; sharing is explicit. No real-time messaging.
create table if not exists public.discussions (
  id uuid primary key default gen_random_uuid(),
  cohort_id text,
  pathway_id text references public.pathways(id),
  author_id uuid references auth.users(id) on delete set null,
  title text not null check (char_length(trim(title)) between 2 and 200),
  body text not null,
  visibility text not null default 'cohort' check (visibility in ('public', 'cohort', 'private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists discussions_cohort_id_idx
  on public.discussions (cohort_id, created_at desc);
create index if not exists discussions_pathway_id_idx
  on public.discussions (pathway_id, created_at desc);

alter table public.discussions enable row level security;

drop policy if exists "Authenticated users can read public discussions" on public.discussions;
create policy "Authenticated users can read public discussions"
  on public.discussions for select
  to authenticated
  using (visibility = 'public' or author_id = auth.uid());

drop policy if exists "Authenticated users can create discussions" on public.discussions;
create policy "Authenticated users can create discussions"
  on public.discussions for insert
  to authenticated
  with check (author_id = auth.uid());

drop policy if exists "Authors can update own discussions" on public.discussions;
create policy "Authors can update own discussions"
  on public.discussions for update
  to authenticated
  using (author_id = auth.uid());

drop policy if exists "Admins can manage discussions" on public.discussions;
create policy "Admins can manage discussions"
  on public.discussions for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.discussion_comments (
  id uuid primary key default gen_random_uuid(),
  discussion_id uuid not null references public.discussions(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists discussion_comments_discussion_id_idx
  on public.discussion_comments (discussion_id, created_at);

alter table public.discussion_comments enable row level security;

drop policy if exists "Authenticated users can read comments" on public.discussion_comments;
create policy "Authenticated users can read comments"
  on public.discussion_comments for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can create comments" on public.discussion_comments;
create policy "Authenticated users can create comments"
  on public.discussion_comments for insert
  to authenticated
  with check (author_id = auth.uid());

drop policy if exists "Admins can manage discussion comments" on public.discussion_comments;
create policy "Admins can manage discussion comments"
  on public.discussion_comments for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Competency records (Pathfinder 2.0 — Milestone 8)
-- Evidence-backed professional growth. Distinguish self-reported competencies
-- from verified competencies; completion is not proof of competence.
create table if not exists public.competency_records (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  pathway_id text references public.pathways(id),
  competency_name text not null,
  description text,
  evidence_id uuid,
  review_id uuid,
  assessment_status text not null default 'self_reported' check (assessment_status in (
    'self_reported',
    'evidence_submitted',
    'reviewed',
    'verified',
    'requires_improvement'
  )),
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists competency_records_learner_id_idx
  on public.competency_records (learner_id, assessment_status);

alter table public.competency_records enable row level security;

drop policy if exists "Learners can read own competencies" on public.competency_records;
create policy "Learners can read own competencies"
  on public.competency_records for select
  to authenticated
  using (
    exists (
      select 1 from public.learners l
      where l.id = competency_records.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Learners can insert own competencies" on public.competency_records;
create policy "Learners can insert own competencies"
  on public.competency_records for insert
  to authenticated
  with check (
    exists (
      select 1 from public.learners l
      where l.id = competency_records.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Admins can read all competency records" on public.competency_records;
create policy "Admins can read all competency records"
  on public.competency_records for select
  to authenticated
  using (public.is_admin());
