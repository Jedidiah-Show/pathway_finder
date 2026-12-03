-- Ordered additive migration — Pathfinder 2.1 review outputs and recommendations.

alter table public.reviews
  add column if not exists generated_summary jsonb not null default '{}'::jsonb,
  add column if not exists evidence_gaps jsonb not null default '[]'::jsonb,
  add column if not exists missed_objectives jsonb not null default '[]'::jsonb,
  add column if not exists recommended_activities jsonb not null default '[]'::jsonb,
  add column if not exists ai_assisted boolean not null default false;

create table if not exists public.review_recommendations (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  recommendation_type text not null check (recommendation_type in (
    'continue',
    'prioritize',
    'corrective',
    'reschedule',
    'mentor',
    'evidence'
  )),
  title text not null,
  description text,
  source_activity_id uuid references public.learner_activities(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','accepted','dismissed','converted')),
  created_activity_id uuid references public.learner_activities(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists review_recommendations_learner_idx
  on public.review_recommendations (learner_id, status, created_at desc);

alter table public.review_recommendations enable row level security;

drop policy if exists "Learners read own review recommendations" on public.review_recommendations;
create policy "Learners read own review recommendations"
  on public.review_recommendations for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.learners l
      where l.id = review_recommendations.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Learners manage own recommendation status" on public.review_recommendations;
create policy "Learners manage own recommendation status"
  on public.review_recommendations for update to authenticated
  using (
    exists (
      select 1 from public.learners l
      where l.id = review_recommendations.learner_id
        and l.auth_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.learners l
      where l.id = review_recommendations.learner_id
        and l.auth_user_id = auth.uid()
    )
  );
