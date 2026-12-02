-- Ordered additive migration — Milestone 5/6 reviews and improvement actions.

create table if not exists public.improvement_actions (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  review_id uuid references public.reviews(id) on delete set null,
  assigned_by uuid references auth.users(id) on delete set null,
  title text not null,
  description text,
  due_date date,
  status text not null default 'pending' check (status in ('pending','in_progress','completed','cancelled')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists improvement_actions_learner_idx
  on public.improvement_actions (learner_id, status, due_date);

alter table public.improvement_actions enable row level security;

drop policy if exists "Learners read own improvement actions" on public.improvement_actions;
create policy "Learners read own improvement actions"
  on public.improvement_actions for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.learners l
      where l.id = improvement_actions.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Assigned mentors read improvement actions" on public.improvement_actions;
create policy "Assigned mentors read improvement actions"
  on public.improvement_actions for select to authenticated
  using (
    exists (
      select 1 from public.mentor_assignments m
      where m.learner_id = improvement_actions.learner_id
        and m.mentor_id = auth.uid()
        and m.status = 'active'
    )
  );

drop policy if exists "Admins manage improvement actions" on public.improvement_actions;
create policy "Admins manage improvement actions"
  on public.improvement_actions for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());
