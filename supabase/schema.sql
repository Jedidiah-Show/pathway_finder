-- Pathfinder — Supabase PostgreSQL schema
-- Run this in the Supabase SQL editor. It is safe to re-run (idempotent seed).

create extension if not exists pgcrypto;

-- Assessment versions -------------------------------------------------------
create table if not exists public.assessment_versions (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  title text not null,
  is_active boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Pathways ------------------------------------------------------------------
create table if not exists public.pathways (
  id text primary key check (char_length(id) between 2 and 4),
  name text not null,
  short_description text not null,
  focus text not null,
  beginner_project text not null,
  sort_order integer not null unique,
  created_at timestamptz not null default now()
);

-- Participants --------------------------------------------------------------
create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(trim(full_name)) between 2 and 100),
  experience_level text not null check (experience_level in (
    'complete-beginner',
    'some-python',
    'basic-programming',
    'previous-projects'
  )),
  availability text not null check (availability in (
    '2-3-hours',
    '4-5-hours',
    '6-8-hours',
    'full-time'
  )),
  created_at timestamptz not null default now()
);

-- Submissions ----------------------------------------------------------------
-- Only a SHA-256 hash of the result token is stored. The raw token is shown
-- to the participant once and cannot be recovered from the database.
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  assessment_version_id uuid not null references public.assessment_versions(id),
  result_token_hash text not null unique check (char_length(result_token_hash) = 64),
  submission_fingerprint text not null unique check (char_length(submission_fingerprint) = 64),
  answers jsonb not null,
  scores jsonb not null,
  top_pathway_ids text[] not null check (cardinality(top_pathway_ids) between 1 and 3),
  created_at timestamptz not null default now()
);

create index if not exists submissions_created_at_idx on public.submissions (created_at desc);
create index if not exists submissions_participant_id_idx on public.submissions (participant_id);

-- Administrator allowlist ---------------------------------------------------
-- No public registration route exists. Add an administrator by inserting their
-- (lowercase) Auth email here after creating the user in Supabase Auth.
create table if not exists public.admin_allowlist (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

-- Admin check used by RLS policies ------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.admin_allowlist a
    where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke execute on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- Row Level Security ---------------------------------------------------------
alter table public.assessment_versions enable row level security;
alter table public.pathways enable row level security;
alter table public.participants enable row level security;
alter table public.submissions enable row level security;
alter table public.admin_allowlist enable row level security;

-- Non-sensitive reference data is readable by everyone.
drop policy if exists "Anyone can read pathways" on public.pathways;
create policy "Anyone can read pathways"
  on public.pathways for select
  to anon, authenticated
  using (true);

drop policy if exists "Anyone can read assessment versions" on public.assessment_versions;
create policy "Anyone can read assessment versions"
  on public.assessment_versions for select
  to anon, authenticated
  using (true);

-- Private data: authenticated administrators only. There are deliberately no
-- anon policies, and no public insert/update/delete policies on these tables.
-- The server-side submission endpoint uses the service role, which bypasses
-- RLS and is never exposed to the browser.
drop policy if exists "Admins can read participants" on public.participants;
create policy "Admins can read participants"
  on public.participants for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins can read submissions" on public.submissions;
create policy "Admins can read submissions"
  on public.submissions for select
  to authenticated
  using (public.is_admin());

-- admin_allowlist intentionally has no policies: service role only.

-- Seed ----------------------------------------------------------------------
insert into public.assessment_versions (version, title, is_active, config)
values (
  'v1',
  'Technology Career Pathways Assessment — Engineering Workation 2026/2027',
  true,
  '{"questionCount": 10, "pathwayCount": 13}'::jsonb
)
on conflict (version) do update set
  title = excluded.title,
  is_active = true,
  config = excluded.config;

insert into public.pathways (id, name, short_description, focus, beginner_project, sort_order)
values
  ('FE', 'Frontend Engineering', 'Build the interfaces people interact with.',
   'Frontend engineering focuses on creating accessible, responsive interfaces and turning product ideas into interactive experiences in the browser.',
   'Build a personal portfolio site with a responsive layout, a small interactive component, and an accessible navigation menu.', 1),
  ('BE', 'Backend Engineering', 'Design the logic, APIs and data behind products.',
   'Backend engineering focuses on application logic, APIs, databases, authentication and the services that make products work reliably.',
   'Build a small task management API with user accounts, input validation, a database and a few well-tested endpoints.', 2),
  ('FS', 'Full-stack Engineering', 'Work across the interface and the underlying system.',
   'Full-stack engineering focuses on connecting user interfaces with APIs, databases and server-side logic to deliver complete product features.',
   'Build a simple reading-list app with a frontend, an API, a database and a deployment to a free hosting provider.', 3),
  ('AI', 'AI Engineering', 'Create applications powered by AI models and services.',
   'AI Engineering focuses on building applications using AI models and services, including prompting, retrieval, evaluation and integrating model outputs into useful products.',
   'Build an AI-powered document assistant that answers questions about a small set of documents and shows its sources.', 4),
  ('ML', 'Machine Learning Engineering', 'Train, evaluate and deploy machine learning models.',
   'Machine Learning Engineering focuses on training, evaluating, and deploying machine learning models, including data preparation, model selection and monitoring.',
   'Train a small classifier on a public dataset, evaluate it with a held-out test set, and expose it through a simple API.', 5),
  ('DA', 'Data Analytics', 'Turn data into clear, actionable insights.',
   'Data analytics focuses on exploring datasets, cleaning information, finding trends and communicating insights through charts and reports.',
   'Analyse a public CSV dataset, clean it, create three charts and write a short report explaining what you found.', 6),
  ('DS', 'Data Science', 'Use statistics and experimentation to answer questions.',
   'Data Science focuses on statistical analysis, experimentation, and predictive insights, combining domain questions with data and modelling.',
   'Analyse a public dataset, test a simple hypothesis with statistical reasoning and present your conclusions and limitations.', 7),
  ('DE', 'Data Engineering', 'Build reliable pipelines and data infrastructure.',
   'Data Engineering focuses on building reliable data pipelines and infrastructure that move, transform and store data so it can be used dependably.',
   'Create a small pipeline that loads a public CSV, cleans it, stores it in a database and refreshes on a schedule.', 8),
  ('CP', 'Cloud, DevOps and Platform Engineering', 'Automate infrastructure, deployments and reliability.',
   'Cloud/DevOps/Platform Engineering focuses on infrastructure, automation, deployment, and reliability, including monitoring and repeatable environments.',
   'Containerise a small app, write an automated deployment pipeline and add basic health checks and monitoring.', 9),
  ('CY', 'Cybersecurity', 'Protect systems and manage security risks.',
   'Cybersecurity focuses on protecting systems, identifying vulnerabilities, and managing security risks through careful analysis and secure practices.',
   'Set up a small lab environment, practise basic hardening checks and document how you would secure a simple web application.', 10),
  ('QA', 'Quality Assurance and Software Testing', 'Find defects and raise confidence in software.',
   'Quality assurance and software testing focuses on designing test cases, finding defects early and improving the reliability and usability of software.',
   'Write a test plan and a small automated test suite for a simple application, covering common and edge-case user flows.', 11),
  ('MO', 'Mobile Development', 'Build applications for phones and tablets.',
   'Mobile development focuses on building responsive applications for phones and tablets, with attention to touch interactions, performance and platform conventions.',
   'Build a simple mobile app with two screens, local storage and a form that validates input before saving.', 12),
  ('UX', 'UI/UX and Product Design', 'Shape usable, thoughtful digital experiences.',
   'UI/UX and product design focuses on understanding users, designing clear interfaces and improving how people experience a product.',
   'Redesign one screen of an app you use often: sketch the current flow, identify problems and create a clearer prototype.', 13)
on conflict (id) do update set
  name = excluded.name,
  short_description = excluded.short_description,
  focus = excluded.focus,
  beginner_project = excluded.beginner_project,
  sort_order = excluded.sort_order;

-- Example administrator (replace with your own Auth user email):
-- insert into public.admin_allowlist (email) values ('admin@example.com')
--   on conflict (email) do nothing;

-- Learner accounts (Pathfinder 2.0 — Workation Learning Hub) -------------------
create table if not exists public.learners (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default now()
);

alter table public.submissions
  add column if not exists learner_id uuid references public.learners(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'submissions_learner_id_fkey'
      and conrelid = 'public.submissions'::regclass
  ) then
    alter table public.submissions
      add constraint submissions_learner_id_fkey
        foreign key (learner_id) references public.learners(id) on delete set null;
  end if;
end
$$;

alter table public.learners enable row level security;

-- Personalized learner roadmaps (Pathfinder 2.0 — Workation Learning Hub) ------
-- The generated roadmap is stored as a snapshot so later template changes never
-- silently alter an active learner's plan.
create table if not exists public.learner_roadmaps (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  pathway_id text not null references public.pathways(id),
  career_objective text not null,
  status text not null default 'draft' check (status in ('draft', 'active', 'completed')),
  roadmap jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists learner_roadmaps_learner_id_idx
  on public.learner_roadmaps (learner_id, status);

alter table public.learner_roadmaps enable row level security;

drop policy if exists "Admins can read learner roadmaps" on public.learner_roadmaps;
create policy "Admins can read learner roadmaps"
  on public.learner_roadmaps for select
  to authenticated
  using (public.is_admin());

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
