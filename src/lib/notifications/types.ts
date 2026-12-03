export const NOTIFICATION_EVENT_TYPES = [
  "daily_plan_available",
  "daily_plan_reminder",
  "activity_due_soon",
  "activity_overdue",
  "end_of_day_review_due",
  "weekly_review_due",
  "monthly_review_due",
  "mentor_feedback_received",
  "evidence_needs_improvement",
  "improvement_action_assigned",
  "project_milestone_due",
  "project_assignment_received",
  "project_update_received",
] as const;

export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

export interface NotificationCandidate {
  userId: string;
  learnerId: string | null;
  notificationType: NotificationEventType;
  title: string;
  body: string | null;
  actionUrl: string | null;
  metadata: Record<string, unknown>;
  idempotencyKey: string;
}

export interface NotificationPreferences {
  timezone: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  dailyPlanReminderEnabled: boolean;
  dailyPlanReminderTime: string; // HH:mm
  endOfDayReminderEnabled: boolean;
  endOfDayReminderTime: string;
  weeklyReviewReminderEnabled: boolean;
  weeklyReviewDay: number; // 0 = Sunday
  weeklyReviewTime: string;
  monthlyReviewReminderEnabled: boolean;
  monthlyReviewDay: number; // 1..28
  monthlyReviewTime: string;
  deadlineRemindersEnabled: boolean;
  mentorFeedbackEnabled: boolean;
  projectNotificationsEnabled: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  timezone: "UTC",
  inAppEnabled: true,
  emailEnabled: false,
  dailyPlanReminderEnabled: true,
  dailyPlanReminderTime: "08:00",
  endOfDayReminderEnabled: true,
  endOfDayReminderTime: "18:00",
  weeklyReviewReminderEnabled: true,
  weeklyReviewDay: 5,
  weeklyReviewTime: "17:00",
  monthlyReviewReminderEnabled: true,
  monthlyReviewDay: 1,
  monthlyReviewTime: "17:00",
  deadlineRemindersEnabled: true,
  mentorFeedbackEnabled: true,
  projectNotificationsEnabled: true,
  quietHoursStart: null,
  quietHoursEnd: null,
};
