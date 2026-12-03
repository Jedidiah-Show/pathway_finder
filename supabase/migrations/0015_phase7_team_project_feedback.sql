-- Ordered additive migration — Phase 7 team project feedback + peer review.
-- Additive; no data loss. Peer review respects team project membership.

create table if not exists public.team_project_feedback (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.team_projects(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  kind text not null default 'feedback' check (kind in ('feedback', 'peer_review')),
  body text not null check (char_length(body) between 1 and 4000),
  rating integer check (rating between 1 and 5),
  created_at timestamptz not null default now()
);

create index if not exists team_project_feedback_project_idx
  on public.team_project_feedback (project_id, created_at desc);

alter table public.team_project_feedback enable row level security;

-- Members (and admins) read feedback on projects they can access.
drop policy if exists "Members read team project feedback" on public.team_project_feedback;
create policy "Members read team project feedback"
  on public.team_project_feedback for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.team_project_members m
      where m.project_id = team_project_feedback.project_id
        and m.user_id = auth.uid()
    )
  );

-- Only project members can add feedback; author is the caller.
drop policy if exists "Members add team project feedback" on public.team_project_feedback;
create policy "Members add team project feedback"
  on public.team_project_feedback for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.team_project_members m
      where m.project_id = team_project_feedback.project_id
        and m.user_id = auth.uid()
    )
  );

-- Authors can edit/remove their own feedback.
drop policy if exists "Authors manage own team project feedback" on public.team_project_feedback;
create policy "Authors manage own team project feedback"
  on public.team_project_feedback for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());

drop policy if exists "Authors delete own team project feedback" on public.team_project_feedback;
create policy "Authors delete own team project feedback"
  on public.team_project_feedback for delete to authenticated
  using (author_id = auth.uid());
