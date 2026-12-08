import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { dispatchCandidates, getNotificationPreferences, retryFailedEmails } from "@/lib/notifications/service";
import { generateReminderCandidates, type SchedulableActivity } from "@/lib/notifications/schedule";

export const dynamic = "force-dynamic";

// Cap work per invocation.
const BATCH_LIMIT = 200;

function appUrlFrom(request: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

async function handle(request: Request): Promise<NextResponse> {
  // Server-only secret; unauthorized invocation is rejected.
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  const headerSecret = request.headers.get("x-cron-secret");
  if (!secret || (authorization !== `Bearer ${secret}` && headerSecret !== secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdmin();
  const appUrl = appUrlFrom(request);
  const now = new Date();

  // Learners with an authenticated user id.
  const { data: learners, error: learnersError } = await supabase
    .from("learners")
    .select("id, auth_user_id")
    .not("auth_user_id", "is", null)
    .limit(BATCH_LIMIT);
  if (learnersError) {
    return NextResponse.json({ error: `Could not load learners: ${learnersError.message}` }, { status: 500 });
  }

  let processed = 0;
  let created = 0;
  let emailed = 0;
  let emailFailed = 0;
  const errors: string[] = [];

  for (const learner of learners ?? []) {
    if (processed >= BATCH_LIMIT) break;
    try {
      const userId = learner.auth_user_id as string;
      const preferences = await getNotificationPreferences(userId);

      const { data: activities, error: activitiesError } = await supabase
        .from("learner_activities")
        .select("id, title, scheduled_date, due_date, status")
        .eq("learner_id", learner.id)
        .neq("status", "completed")
        .neq("status", "verified")
        .limit(500);
      if (activitiesError) throw new Error(activitiesError.message);

      const schedulable: SchedulableActivity[] = ((activities ?? []) as Array<{
        id: string;
        title: string;
        scheduled_date: string | null;
        due_date: string | null;
        status: string;
      }>).map((a) => ({
        id: a.id,
        title: a.title,
        scheduledDate: a.scheduled_date,
        dueDate: a.due_date,
        status: a.status,
      }));

      // Project milestones (capstone + weekly + monthly project deadlines where present).
      const { data: milestones } = await supabase
        .from("learner_capstone_milestones")
        .select("id, title, due_date, status")
        .eq("learner_id", learner.id)
        .not("due_date", "is", null)
        .limit(200);
      const { data: weeklyProjects } = await supabase
        .from("learner_weekly_projects")
        .select("id, title, due_date, status")
        .eq("learner_id", learner.id)
        .not("due_date", "is", null)
        .limit(200);
      const { data: monthlyProjects } = await supabase
        .from("learner_monthly_projects")
        .select("id, title, due_date, status")
        .eq("learner_id", learner.id)
        .not("due_date", "is", null)
        .limit(200);
      const projectMilestones = [
        ...((milestones ?? []) as Array<{ id: string; title: string; due_date: string | null; status: string }>),
        ...((weeklyProjects ?? []) as Array<{ id: string; title: string; due_date: string | null; status: string }>),
        ...((monthlyProjects ?? []) as Array<{ id: string; title: string; due_date: string | null; status: string }>),
      ].map((m) => ({ id: m.id, title: m.title, dueDate: m.due_date, status: m.status }));

      const candidates = generateReminderCandidates({
        now,
        preferences,
        userId,
        learnerId: learner.id as string,
        activities: schedulable,
        projectMilestones,
      });

      const result = await dispatchCandidates(candidates, preferences, appUrl, BATCH_LIMIT);
      created += result.created;
      emailed += result.emailed;
      emailFailed += result.emailFailed;
      processed += 1;
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "unknown error");
    }
  }

  // Safely retry previously failed email deliveries.
  let retry = { retried: 0, succeeded: 0, failed: 0 };
  try {
    retry = await retryFailedEmails(appUrl);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "retry failed");
  }

  // Record execution outcome.
  await supabase.from("audit_logs").insert({
    actor_id: null,
    action: "notification_scheduler_run",
    entity_type: "notifications",
    entity_id: null,
    metadata: { processed, created, emailed, email_failed: emailFailed, retry, errors_count: errors.length, ran_at: now.toISOString() },
  });

  return NextResponse.json({ ok: true, processed, created, emailed, emailFailed, retry, errors });
}

export async function GET(request: Request): Promise<NextResponse> {
  return handle(request);
}

export async function POST(request: Request): Promise<NextResponse> {
  return handle(request);
}
