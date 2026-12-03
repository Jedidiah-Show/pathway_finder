-- Ordered additive migration — Pathfinder 2.1 Phase 5 notifications.
-- In-app notifications + preferences + delivery logs. Additive; no data loss.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  learner_id uuid references public.learners(id) on delete cascade,
  notification_type text not null,
  title text not null,
  body text,
  action_url text,
  metadata jsonb not null default '{}'::jsonb,
  idempotency_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (idempotency_key)
);

create index if not exists notifications_user_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id) where read_at is null;

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'UTC',
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default false,
  daily_plan_reminder_enabled boolean not null default true,
  daily_plan_reminder_time time not null default '08:00',
  end_of_day_reminder_enabled boolean not null default true,
  end_of_day_reminder_time time not null default '18:00',
  weekly_review_reminder_enabled boolean not null default true,
  weekly_review_day integer not null default 5 check (weekly_review_day between 0 and 6), -- 0=Sunday
  weekly_review_time time not null default '17:00',
  monthly_review_reminder_enabled boolean not null default true,
  monthly_review_day integer not null default 1 check (monthly_review_day between 1 and 28),
  monthly_review_time time not null default '17:00',
  deadline_reminders_enabled boolean not null default true,
  mentor_feedback_enabled boolean not null default true,
  project_notifications_enabled boolean not null default true,
  quiet_hours_start time,
  quiet_hours_end time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  channel text not null check (channel in ('in_app', 'email')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'retrying', 'skipped')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  provider_message_id text,
  next_attempt_at timestamptz,
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists notification_deliveries_status_idx
  on public.notification_deliveries (status, next_attempt_at);
create index if not exists notification_deliveries_notification_idx
  on public.notification_deliveries (notification_id);

alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notification_deliveries enable row level security;

-- Notifications: owned by the recipient; no one else can read private content.
drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications"
  on public.notifications for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Users mark own notifications read" on public.notifications;
create policy "Users mark own notifications read"
  on public.notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
-- Clients may only flip read state; content columns are server-managed.
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

drop policy if exists "Users read own notification preferences" on public.notification_preferences;
create policy "Users read own notification preferences"
  on public.notification_preferences for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Users manage own notification preferences" on public.notification_preferences;
create policy "Users manage own notification preferences"
  on public.notification_preferences for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Delivery logs are server-managed; learners read only logs for own notifications.
drop policy if exists "Users read own notification deliveries" on public.notification_deliveries;
create policy "Users read own notification deliveries"
  on public.notification_deliveries for select to authenticated
  using (
    exists (
      select 1 from public.notifications n
      where n.id = notification_deliveries.notification_id
        and n.user_id = auth.uid()
    )
  );
-- No INSERT/UPDATE/DELETE policies for clients: only the service role writes deliveries.
