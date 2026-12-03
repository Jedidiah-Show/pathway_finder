-- Ordered additive migration — link daily activity execution to project outcomes.

alter table public.learner_weekly_projects
  add column if not exists capstone_project_id uuid
    references public.learner_capstone_projects(id) on delete set null;

alter table public.learner_activities
  add column if not exists weekly_project_id uuid
    references public.learner_weekly_projects(id) on delete set null;

create index if not exists learner_weekly_projects_capstone_idx
  on public.learner_weekly_projects (capstone_project_id);
create index if not exists learner_activities_weekly_project_idx
  on public.learner_activities (weekly_project_id);

create or replace function public.validate_learner_project_links()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_learner_id uuid;
  v_roadmap_id uuid;
begin
  if tg_table_name = 'learner_weekly_projects' then
    if new.monthly_project_id is not null then
      select learner_id, roadmap_id into v_learner_id, v_roadmap_id
      from public.learner_monthly_projects
      where id = new.monthly_project_id;

      if not found or v_learner_id <> new.learner_id or v_roadmap_id <> new.roadmap_id then
        raise exception 'Weekly and monthly projects must belong to the same learner roadmap.';
      end if;
    end if;

    if new.capstone_project_id is null then
      return new;
    end if;

    select learner_id, roadmap_id into v_learner_id, v_roadmap_id
    from public.learner_capstone_projects
    where id = new.capstone_project_id;

    if not found or v_learner_id <> new.learner_id or v_roadmap_id <> new.roadmap_id then
      raise exception 'Weekly and capstone projects must belong to the same learner roadmap.';
    end if;
  elsif tg_table_name = 'learner_activities' then
    if new.weekly_project_id is null then
      return new;
    end if;

    select learner_id, roadmap_id into v_learner_id, v_roadmap_id
    from public.learner_weekly_projects
    where id = new.weekly_project_id;

    if not found or v_learner_id <> new.learner_id or v_roadmap_id <> new.roadmap_id then
      raise exception 'Activity and weekly project must belong to the same learner roadmap.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists validate_learner_weekly_project_capstone_link
  on public.learner_weekly_projects;
create trigger validate_learner_weekly_project_capstone_link
  before insert or update of monthly_project_id, capstone_project_id, learner_id, roadmap_id
  on public.learner_weekly_projects
  for each row execute function public.validate_learner_project_links();

drop trigger if exists validate_learner_activity_weekly_project_link
  on public.learner_activities;
create trigger validate_learner_activity_weekly_project_link
  before insert or update of weekly_project_id, learner_id, roadmap_id
  on public.learner_activities
  for each row execute function public.validate_learner_project_links();
