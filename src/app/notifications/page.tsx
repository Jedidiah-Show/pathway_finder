import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  countUnreadNotifications,
  getNotificationPreferences,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreferences,
} from "@/lib/notifications/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Notifications",
  robots: { index: false, follow: false },
};

async function requireUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return user.id;
}

async function markRead(formData: FormData) {
  "use server";
  const userId = await requireUserId();
  const notificationId = String(formData.get("notificationId") ?? "");
  if (notificationId) await markNotificationRead(userId, notificationId);
  revalidatePath("/notifications");
}

async function markAllRead() {
  "use server";
  const userId = await requireUserId();
  await markAllNotificationsRead(userId);
  revalidatePath("/notifications");
}

function checked(formData: FormData, name: string): boolean {
  return formData.get(name) === "on" || formData.get(name) === "true";
}

async function savePreferences(formData: FormData) {
  "use server";
  const userId = await requireUserId();
  const timezone = String(formData.get("timezone") ?? "UTC").trim() || "UTC";
  await updateNotificationPreferences(userId, {
    timezone,
    inAppEnabled: checked(formData, "inAppEnabled"),
    emailEnabled: checked(formData, "emailEnabled"),
    dailyPlanReminderEnabled: checked(formData, "dailyPlanReminderEnabled"),
    dailyPlanReminderTime: String(formData.get("dailyPlanReminderTime") ?? "08:00"),
    endOfDayReminderEnabled: checked(formData, "endOfDayReminderEnabled"),
    endOfDayReminderTime: String(formData.get("endOfDayReminderTime") ?? "18:00"),
    weeklyReviewReminderEnabled: checked(formData, "weeklyReviewReminderEnabled"),
    monthlyReviewReminderEnabled: checked(formData, "monthlyReviewReminderEnabled"),
    deadlineRemindersEnabled: checked(formData, "deadlineRemindersEnabled"),
    mentorFeedbackEnabled: checked(formData, "mentorFeedbackEnabled"),
    projectNotificationsEnabled: checked(formData, "projectNotificationsEnabled"),
    quietHoursStart: String(formData.get("quietHoursStart") ?? "").trim() || null,
    quietHoursEnd: String(formData.get("quietHoursEnd") ?? "").trim() || null,
  });
  revalidatePath("/notifications");
}

export default async function NotificationsPage() {
  const userId = await requireUserId();
  const [notifications, unread, preferences] = await Promise.all([
    listNotifications(userId).catch(() => []),
    countUnreadNotifications(userId).catch(() => 0),
    getNotificationPreferences(userId).catch(() => null),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:p-8">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Notifications</h1>
          <p className="text-sm text-muted-foreground">{unread} unread</p>
        </div>
        <form action={markAllRead}>
          <Button type="submit" variant="outline" size="sm" disabled={unread === 0}>Mark all as read</Button>
        </form>
      </header>

      <Card className="border-white/10 bg-card/80">
        <CardHeader>
          <CardTitle className="text-lg">Recent</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {notifications.length === 0 ? (
            <p className="text-sm text-muted-foreground">No notifications yet.</p>
          ) : notifications.map((notification) => {
            const isUnread = !notification.read_at;
            return (
              <div key={String(notification.id)} className="rounded-lg border border-white/10 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      {isUnread ? <Badge>New</Badge> : null}
                      <span className="text-sm font-medium">{String(notification.title)}</span>
                    </div>
                    {notification.body ? <p className="mt-1 text-sm text-muted-foreground">{String(notification.body)}</p> : null}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {String(notification.notification_type)} · {new Date(String(notification.created_at)).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    {notification.action_url ? (
                      <a className="text-xs underline" href={String(notification.action_url)}>Open</a>
                    ) : null}
                    {isUnread ? (
                      <form action={markRead}>
                        <input type="hidden" name="notificationId" value={String(notification.id)} />
                        <Button type="submit" size="sm" variant="ghost">Mark read</Button>
                      </form>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card className="border-white/10 bg-card/80">
        <CardHeader>
          <CardTitle className="text-lg">Preferences</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={savePreferences} className="grid gap-3 text-sm">
            <label className="flex flex-col gap-1">Timezone
              <input name="timezone" defaultValue={preferences?.timezone ?? "UTC"} className="h-9 rounded-md border border-white/10 bg-background px-2" />
            </label>
            <label className="flex items-center gap-2"><input type="checkbox" name="inAppEnabled" defaultChecked={preferences?.inAppEnabled ?? true} /> In-app notifications</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="emailEnabled" defaultChecked={preferences?.emailEnabled ?? false} /> Email notifications</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="dailyPlanReminderEnabled" defaultChecked={preferences?.dailyPlanReminderEnabled ?? true} /> Daily plan reminder</label>
            <label className="flex items-center gap-2">Daily reminder time <input type="time" name="dailyPlanReminderTime" defaultValue={preferences?.dailyPlanReminderTime ?? "08:00"} className="h-9 rounded-md border border-white/10 bg-background px-2" /></label>
            <label className="flex items-center gap-2"><input type="checkbox" name="endOfDayReminderEnabled" defaultChecked={preferences?.endOfDayReminderEnabled ?? true} /> End-of-day reminder</label>
            <label className="flex items-center gap-2">End-of-day time <input type="time" name="endOfDayReminderTime" defaultValue={preferences?.endOfDayReminderTime ?? "18:00"} className="h-9 rounded-md border border-white/10 bg-background px-2" /></label>
            <label className="flex items-center gap-2"><input type="checkbox" name="weeklyReviewReminderEnabled" defaultChecked={preferences?.weeklyReviewReminderEnabled ?? true} /> Weekly review reminder</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="monthlyReviewReminderEnabled" defaultChecked={preferences?.monthlyReviewReminderEnabled ?? true} /> Monthly review reminder</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="deadlineRemindersEnabled" defaultChecked={preferences?.deadlineRemindersEnabled ?? true} /> Deadline reminders</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="mentorFeedbackEnabled" defaultChecked={preferences?.mentorFeedbackEnabled ?? true} /> Mentor feedback &amp; evidence</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="projectNotificationsEnabled" defaultChecked={preferences?.projectNotificationsEnabled ?? true} /> Project notifications</label>
            <label className="flex items-center gap-2">Quiet hours <input type="time" name="quietHoursStart" defaultValue={preferences?.quietHoursStart ?? ""} className="h-9 rounded-md border border-white/10 bg-background px-2" /> to <input type="time" name="quietHoursEnd" defaultValue={preferences?.quietHoursEnd ?? ""} className="h-9 rounded-md border border-white/10 bg-background px-2" /></label>
            <Button type="submit" size="sm" variant="outline" className="w-fit">Save preferences</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
