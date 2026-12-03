-- Ordered additive migration — atomic project review and verification records.

alter table public.project_review_records
  add column if not exists criterion_results jsonb not null default '[]'::jsonb;

alter table public.project_evidence
  drop constraint if exists project_evidence_project_type_check;
alter table public.project_evidence
  add constraint project_evidence_project_type_check
  check (project_type in ('weekly', 'monthly', 'capstone', 'capstone_milestone', 'team'));

alter table public.project_review_records
  drop constraint if exists project_review_records_project_type_check;
alter table public.project_review_records
  add constraint project_review_records_project_type_check
  check (project_type in ('weekly', 'monthly', 'capstone', 'capstone_milestone', 'team'));

drop policy if exists "Learners insert own project evidence" on public.project_evidence;
create policy "Learners insert own project evidence"
  on public.project_evidence for insert to authenticated
  with check (
    exists (
      select 1
      from public.learners l
      join public.learner_roadmaps r
        on r.id = project_evidence.roadmap_id and r.learner_id = l.id
      where l.id = project_evidence.learner_id
        and l.auth_user_id = auth.uid()
        and (
          (
            project_evidence.project_type = 'weekly'
            and exists (
              select 1 from public.learner_weekly_projects p
              where p.id = project_evidence.project_id
                and p.learner_id = l.id and p.roadmap_id = r.id
            )
          )
          or (
            project_evidence.project_type = 'monthly'
            and exists (
              select 1 from public.learner_monthly_projects p
              where p.id = project_evidence.project_id
                and p.learner_id = l.id and p.roadmap_id = r.id
            )
          )
          or (
            project_evidence.project_type = 'capstone'
            and exists (
              select 1 from public.learner_capstone_projects p
              where p.id = project_evidence.project_id
                and p.learner_id = l.id and p.roadmap_id = r.id
            )
          )
          or (
            project_evidence.project_type = 'capstone_milestone'
            and exists (
              select 1
              from public.learner_capstone_milestones m
              join public.learner_capstone_projects p
                on p.id = m.capstone_project_id and p.learner_id = m.learner_id
              where m.id = project_evidence.project_id
                and m.learner_id = l.id and p.roadmap_id = r.id
            )
          )
          or (
            project_evidence.project_type = 'team'
            and exists (
              select 1 from public.team_project_members m
              where m.project_id = project_evidence.project_id and m.user_id = auth.uid()
            )
          )
        )
    )
  );

create or replace function public.review_learner_project(
  p_learner_id uuid,
  p_reviewer_id uuid,
  p_project_type text,
  p_project_id uuid,
  p_status text,
  p_strengths text,
  p_weaknesses text,
  p_blockers text,
  p_overall_feedback text,
  p_action_items jsonb,
  p_criterion_results jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_acceptance_criteria jsonb;
  v_review public.project_review_records;
begin
  if p_learner_id is null or p_reviewer_id is null or p_project_id is null then
    raise exception 'Learner, reviewer, and project are required.';
  end if;

  if p_project_type = 'weekly' then
    select acceptance_criteria into v_acceptance_criteria
    from public.learner_weekly_projects
    where id = p_project_id and learner_id = p_learner_id;
  elsif p_project_type = 'monthly' then
    select acceptance_criteria into v_acceptance_criteria
    from public.learner_monthly_projects
    where id = p_project_id and learner_id = p_learner_id;
  elsif p_project_type = 'capstone' then
    select acceptance_criteria into v_acceptance_criteria
    from public.learner_capstone_projects
    where id = p_project_id and learner_id = p_learner_id;
  elsif p_project_type = 'capstone_milestone' then
    select acceptance_criteria into v_acceptance_criteria
    from public.learner_capstone_milestones
    where id = p_project_id and learner_id = p_learner_id;
  else
    raise exception 'Unsupported learner project type.';
  end if;

  if not found then
    raise exception 'Project does not belong to this learner.';
  end if;

  if p_status is null or p_status not in ('reviewed', 'requires_improvement', 'verified') then
    raise exception 'Invalid project review status.';
  end if;
  if jsonb_typeof(p_action_items) is distinct from 'array'
    or jsonb_typeof(p_criterion_results) is distinct from 'array' then
    raise exception 'Project review items must be arrays.';
  end if;

  if p_status = 'verified' then
    if jsonb_typeof(v_acceptance_criteria) is distinct from 'array' then
      raise exception 'Project acceptance criteria must be a non-empty list.';
    end if;
    if jsonb_array_length(v_acceptance_criteria) = 0 then
      raise exception 'Project acceptance criteria must be a non-empty list.';
    end if;
    if exists (
      select 1
      from jsonb_array_elements(v_acceptance_criteria) as criteria(value)
      where jsonb_typeof(criteria.value) <> 'string'
    ) then
      raise exception 'Project acceptance criteria must be strings.';
    end if;
    if jsonb_array_length(p_criterion_results) <> jsonb_array_length(v_acceptance_criteria)
      or exists (
        select 1
        from jsonb_array_elements_text(v_acceptance_criteria) as criteria(value)
        where not p_criterion_results @> jsonb_build_array(criteria.value)
      ) then
      raise exception 'All project acceptance criteria must be met before verification.';
    end if;

    if not exists (
      select 1 from public.project_evidence
      where learner_id = p_learner_id
        and project_type = p_project_type
        and project_id = p_project_id
        and (nullif(trim(external_url), '') is not null or nullif(trim(storage_path), '') is not null)
    ) then
      raise exception 'Project evidence is required before verification.';
    end if;
  end if;

  insert into public.project_review_records (
    learner_id, reviewer_id, project_type, project_id, review_status,
    strengths, weaknesses, blockers, overall_feedback, action_items, criterion_results
  ) values (
    p_learner_id, p_reviewer_id, p_project_type, p_project_id, p_status,
    nullif(p_strengths, ''), nullif(p_weaknesses, ''), nullif(p_blockers, ''),
    nullif(p_overall_feedback, ''), coalesce(p_action_items, '[]'::jsonb),
    coalesce(p_criterion_results, '[]'::jsonb)
  )
  returning * into v_review;

  if p_status <> 'reviewed' then
    if p_project_type = 'weekly' then
      update public.learner_weekly_projects
      set status = p_status, updated_at = now()
      where id = p_project_id and learner_id = p_learner_id;
    elsif p_project_type = 'monthly' then
      update public.learner_monthly_projects
      set status = p_status, updated_at = now()
      where id = p_project_id and learner_id = p_learner_id;
    elsif p_project_type = 'capstone' then
      update public.learner_capstone_projects
      set status = p_status, updated_at = now()
      where id = p_project_id and learner_id = p_learner_id;
    else
      update public.learner_capstone_milestones
      set status = p_status, updated_at = now()
      where id = p_project_id and learner_id = p_learner_id;
    end if;
  end if;

  return to_jsonb(v_review);
end;
$$;

revoke all on function public.review_learner_project(
  uuid, uuid, text, uuid, text, text, text, text, text, jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.review_learner_project(
  uuid, uuid, text, uuid, text, text, text, text, text, jsonb, jsonb
) to service_role;
