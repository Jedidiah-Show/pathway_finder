import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createEmailProvider, renderEmail } from "./email";
import { filterForEmail, filterForInApp } from "./schedule";
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationCandidate, type NotificationPreferences } from "./types";

function snakeToCamelPreferences(row: Record<string, unknown> | null): NotificationPreferences {
  if (!row) return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  return {
    timezone: (row.timezone as string) ?? "UTC",
    inAppEnabled: (row.in_app_enabled as boolean) ?? true,
    emailEnabled: (row.email_enabled as boolean) ?? false,
    dailyPlanReminderEnabled: (row.daily_plan_reminder_enabled as boolean) ?? true,
    dailyPlanReminderTime: String(row.daily_plan_reminder_time ?? "08:00"),
    endOfDayReminderEnabled: (row.end_of_day_reminder_enabled as boolean) ?? true,
    endOfDayReminderTime: String(row.end_of_day_reminder_time ?? "18:00"),
    weeklyReviewReminderEnabled: (row.weekly_review_reminder_enabled as boolean) ?? true,
    weeklyReviewDay: (row.weekly_review_day as number) ?? 5,
    weeklyReviewTime: String(row.weekly_review_time ?? "17:00"),
    monthlyReviewReminderEnabled: (row.monthly_review_reminder_enabled as boolean) ?? true,
    monthlyReviewDay: (row.monthly_review_day as number) ?? 1,
    monthlyReviewTime: String(row.monthly_review_time ?? "17:00"),
    deadlineRemindersEnabled: (row.deadline_reminders_enabled as boolean) ?? true,
    mentorFeedbackEnabled: (row.mentor_feedback_enabled as boolean) ?? true,
    projectNotificationsEnabled: (row.project_notifications_enabled as boolean) ?? true,
    quietHoursStart: row.quiet_hours_start ? String(row.quiet_hours_start) : null,
    quietHoursEnd: row.quiet_hours_end ? String(row.quiet_hours_end) : null,
  };
}

export async function updateNotificationPreferences(userId: string, input: Partial<NotificationPreferences>): Promise<void> {
  const current = await getNotificationPreferences(userId);
  const merged = { ...current, ...input };
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("notification_preferences").upsert({
    user_id: userId,
    timezone: merged.timezone,
    in_app_enabled: merged.inAppEnabled,
    email_enabled: merged.emailEnabled,
    daily_plan_reminder_enabled: merged.dailyPlanReminderEnabled,
    daily_plan_reminder_time: merged.dailyPlanReminderTime,
    end_of_day_reminder_enabled: merged.endOfDayReminderEnabled,
    end_of_day_reminder_time: merged.endOfDayReminderTime,
    weekly_review_reminder_enabled: merged.weeklyReviewReminderEnabled,
    weekly_review_day: merged.weeklyReviewDay,
    weekly_review_time: merged.weeklyReviewTime,
    monthly_review_reminder_enabled: merged.monthlyReviewReminderEnabled,
    monthly_review_day: merged.monthlyReviewDay,
    monthly_review_time: merged.monthlyReviewTime,
    deadline_reminders_enabled: merged.deadlineRemindersEnabled,
    mentor_feedback_enabled: merged.mentorFeedbackEnabled,
    project_notifications_enabled: merged.projectNotificationsEnabled,
    quiet_hours_start: merged.quietHoursStart,
    quiet_hours_end: merged.quietHoursEnd,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) throw new Error(`Could not save notification preferences: ${error.message}`);
}

export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("notification_preferences")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not load notification preferences: ${error.message}`);
  return snakeToCamelPreferences(data as Record<string, unknown> | null);
}

/** Create a notification idempotently. Returns null if it already existed. */
export async function createNotification(candidate: NotificationCandidate): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("notifications")
    .upsert(
      {
        user_id: candidate.userId,
        learner_id: candidate.learnerId,
        notification_type: candidate.notificationType,
        title: candidate.title,
        body: candidate.body,
        action_url: candidate.actionUrl,
        metadata: candidate.metadata,
        idempotency_key: candidate.idempotencyKey,
      },
      { onConflict: "idempotency_key", ignoreDuplicates: true },
    )
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`Could not create notification: ${error.message}`);
  return data?.id ?? null;
}

export async function listNotifications(userId: string, limit = 50): Promise<Array<Record<string, unknown>>> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, notification_type, title, body, action_url, metadata, read_at, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load notifications: ${error.message}`);
  return (data ?? []) as Array<Record<string, unknown>>;
}

export async function countUnreadNotifications(userId: string): Promise<number> {
  const supabase = getSupabaseAdmin();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw new Error(`Could not count notifications: ${error.message}`);
  return count ?? 0;
}

export async function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("user_id", userId); // ownership always enforced
  if (error) throw new Error(`Could not mark notification read: ${error.message}`);
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw new Error(`Could not mark notifications read: ${error.message}`);
}

async function recordDelivery(input: {
  notificationId: string;
  channel: "in_app" | "email";
  status: "pending" | "sent" | "failed" | "retrying" | "skipped";
  attemptCount?: number;
  providerMessageId?: string | null;
  nextAttemptAt?: string | null;
  lastError?: string | null;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  await supabase.from("notification_deliveries").insert({
    notification_id: input.notificationId,
    channel: input.channel,
    status: input.status,
    attempt_count: input.attemptCount ?? 0,
    provider_message_id: input.providerMessageId ?? null,
    next_attempt_at: input.nextAttemptAt ?? null,
    delivered_at: input.status === "sent" ? new Date().toISOString() : null,
    last_error: input.lastError ?? null,
  });
}

/** Retry failed email deliveries safely (attempt cap, backoff). */
export async function retryFailedEmails(appUrl: string, maxAttempts = 5, limit = 50): Promise<{ retried: number; succeeded: number; failed: number }> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("notification_deliveries")
    .select("id, notification_id, attempt_count")
    .eq("channel", "email")
    .in("status", ["failed", "retrying"])
    .lt("attempt_count", maxAttempts)
    .or(`next_attempt_at.is.null,next_attempt_at.lte.${new Date().toISOString()}`)
    .limit(limit);
  if (error) throw new Error(`Could not load failed deliveries: ${error.message}`);

  const provider = createEmailProvider();
  let retried = 0, succeeded = 0, failed = 0;
  for (const delivery of data ?? []) {
    const { data: notification } = await supabase
      .from("notifications")
      .select("title, action_url, user_id")
      .eq("id", delivery.notification_id)
      .maybeSingle();
    const { data: user } = notification
      ? await supabase.auth.admin.getUserById(notification.user_id as string)
      : { data: { user: null } };
    const email = user.user?.email;
    retried += 1;
    if (!notification || !email || provider.name === "noop") {
      await supabase.from("notification_deliveries").update({ status: "skipped", updated_at: new Date().toISOString() }).eq("id", delivery.id);
      continue;
    }
    const result = await provider.send({
      to: email,
      subject: `Pathfinder: ${notification.title}`,
      text: renderEmail({ title: String(notification.title), actionUrl: (notification.action_url as string) ?? null, appUrl }),
    });
    const attemptCount = (delivery.attempt_count as number) + 1;
    if (result.ok) {
      succeeded += 1;
      await supabase.from("notification_deliveries").update({ status: "sent", attempt_count: attemptCount, provider_message_id: result.providerMessageId ?? null, delivered_at: new Date().toISOString(), last_error: null, next_attempt_at: null, updated_at: new Date().toISOString() }).eq("id", delivery.id);
    } else {
      failed += 1;
      const backoffMs = Math.min(60_000 * 2 ** attemptCount, 60 * 60_000);
      await supabase.from("notification_deliveries").update({ status: attemptCount >= maxAttempts ? "failed" : "retrying", attempt_count: attemptCount, last_error: result.error ?? "send failed", next_attempt_at: new Date(Date.now() + backoffMs).toISOString(), updated_at: new Date().toISOString() }).eq("id", delivery.id);
    }
  }
  return { retried, succeeded, failed };
}

/**
 * Process a batch of candidates: create in-app notifications (unless disabled),
 * then attempt email delivery. Email failure never blocks in-app creation.
 */
export async function dispatchCandidates(
  candidates: NotificationCandidate[],
  prefs: NotificationPreferences,
  appUrl: string,
  batchLimit = 100,
): Promise<{ created: number; emailed: number; emailFailed: number }> {
  const provider = createEmailProvider();
  let created = 0, emailed = 0, emailFailed = 0;

  // Always persist the notification record (idempotent); channel preferences
  // control delivery, not history.
  const batch = candidates.slice(0, batchLimit);
  const inAppIds = new Map<string, string | null>();
  const inAppAllowed = filterForInApp(batch, prefs);
  const inAppKeys = new Set(inAppAllowed.map((c) => c.idempotencyKey));
  for (const candidate of batch) {
    const id = await createNotification(candidate);
    inAppIds.set(candidate.idempotencyKey, id);
    if (id) {
      created += 1;
      await recordDelivery({
        notificationId: id,
        channel: "in_app",
        status: inAppKeys.has(candidate.idempotencyKey) ? "sent" : "skipped",
      });
    }
  }

  const supabase = getSupabaseAdmin();
  for (const candidate of filterForEmail(batch, prefs)) {
    const notificationId = inAppIds.get(candidate.idempotencyKey);
    // Resolve recipient email; never log or expose it.
    const { data: user } = await supabase.auth.admin.getUserById(candidate.userId);
    const email = user.user?.email;
    if (!notificationId || !email) continue;

    if (provider.name === "noop") {
      await recordDelivery({ notificationId, channel: "email", status: "skipped" });
      continue;
    }
    const result = await provider.send({
      to: email,
      subject: `Pathfinder: ${candidate.title}`,
      text: renderEmail({ title: candidate.title, actionUrl: candidate.actionUrl, appUrl }),
    });
    if (result.ok) {
      emailed += 1;
      await recordDelivery({ notificationId, channel: "email", status: "sent", providerMessageId: result.providerMessageId ?? null, attemptCount: 1 });
    } else {
      emailFailed += 1;
      await recordDelivery({ notificationId, channel: "email", status: "retrying", attemptCount: 1, lastError: result.error ?? "send failed", nextAttemptAt: new Date(Date.now() + 60_000).toISOString() });
    }
  }

  return { created, emailed, emailFailed };
}
