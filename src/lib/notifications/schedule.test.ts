import { describe, expect, it } from "vitest";
import { generateReminderCandidates, filterForEmail, filterForInApp } from "./schedule";
import { isQuietHours, timeReached, zonedParts } from "./time";
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences } from "./types";

const prefs: NotificationPreferences = { ...DEFAULT_NOTIFICATION_PREFERENCES };

describe("notification timezone + quiet hours", () => {
  it("computes local parts in an IANA timezone", () => {
    // 2026-12-03T12:00:00Z is 07:00 in New York (EST) and 13:00 in Berlin (CET)
    const instant = new Date("2026-12-03T12:00:00.000Z");
    expect(zonedParts(instant, "America/New_York").hm).toBe("07:00");
    expect(zonedParts(instant, "Europe/Berlin").hm).toBe("13:00");
    expect(zonedParts(instant, "UTC").isoDate).toBe("2026-12-03");
  });

  it("falls back to UTC for invalid timezones", () => {
    expect(zonedParts(new Date("2026-12-03T12:00:00.000Z"), "Not/AZone").hm).toBe("12:00");
  });

  it("supports overnight quiet hours", () => {
    expect(isQuietHours("23:00", "22:00", "07:00")).toBe(true);
    expect(isQuietHours("06:00", "22:00", "07:00")).toBe(true);
    expect(isQuietHours("12:00", "22:00", "07:00")).toBe(false);
    expect(isQuietHours("09:00", "01:00", "08:00")).toBe(false);
    expect(isQuietHours("09:00", null, null)).toBe(false);
  });

  it("timeReached compares HH:mm", () => {
    expect(timeReached("08:00", "08:00")).toBe(true);
    expect(timeReached("08:01", "08:00")).toBe(true);
    expect(timeReached("07:59", "08:00")).toBe(false);
  });
});

describe("generateReminderCandidates", () => {
  const userId = "user-1";
  const learnerId = "learner-1";

  it("emits daily plan reminder once per local day at the configured time", () => {
    const now = new Date("2026-12-03T08:30:00.000Z"); // 08:30 UTC
    const result = generateReminderCandidates({ now, preferences: prefs, userId, learnerId, activities: [] });
    const daily = result.filter((c) => c.notificationType === "daily_plan_reminder");
    expect(daily).toHaveLength(1);
    expect(daily[0].idempotencyKey).toBe(`daily_plan_reminder:${userId}:2026-12-03`);
    expect(daily[0].actionUrl).toBe("/today");
  });

  it("respects timezone for local day + time", () => {
    // 13:30 UTC = 08:30 in New York (EST)
    const now = new Date("2026-12-03T13:30:00.000Z");
    const result = generateReminderCandidates({
      now, preferences: { ...prefs, timezone: "America/New_York" }, userId, learnerId, activities: [],
    });
    expect(result.some((c) => c.notificationType === "daily_plan_reminder" && c.idempotencyKey.endsWith("2026-12-03"))).toBe(true);
  });

  it("suppresses time-based reminders during quiet hours", () => {
    const now = new Date("2026-12-03T08:30:00.000Z");
    const result = generateReminderCandidates({
      now, preferences: { ...prefs, quietHoursStart: "00:00", quietHoursEnd: "23:59" }, userId, learnerId, activities: [],
    });
    expect(result).toEqual([]);
  });

  it("does not emit disabled categories", () => {
    const now = new Date("2026-12-03T08:30:00.000Z");
    const result = generateReminderCandidates({
      now, preferences: { ...prefs, dailyPlanReminderEnabled: false, endOfDayReminderEnabled: false }, userId, learnerId, activities: [],
    });
    expect(result.some((c) => c.notificationType === "daily_plan_reminder")).toBe(false);
  });

  it("emits activity_due_soon for tomorrow and activity_overdue once for past-due", () => {
    const now = new Date("2026-12-03T08:30:00.000Z");
    const result = generateReminderCandidates({
      now,
      preferences: prefs,
      userId,
      learnerId,
      activities: [
        { id: "a1", title: "Tomorrow task", scheduledDate: "2026-12-04", dueDate: null, status: "not_started" },
        { id: "a2", title: "Overdue task", scheduledDate: "2026-12-01", dueDate: null, status: "not_started" },
        { id: "a3", title: "Done", scheduledDate: "2026-12-01", dueDate: null, status: "completed" },
        { id: "a4", title: "Today", scheduledDate: "2026-12-03", dueDate: null, status: "not_started" },
      ],
    });
    expect(result.some((c) => c.notificationType === "activity_due_soon" && c.metadata.activityId === "a1")).toBe(true);
    expect(result.some((c) => c.notificationType === "activity_overdue" && c.metadata.activityId === "a2")).toBe(true);
    expect(result.some((c) => c.metadata.activityId === "a3")).toBe(false); // completed ignored
    expect(result.some((c) => c.notificationType === "activity_overdue" && c.metadata.activityId === "a4")).toBe(false);
    expect(result.filter((c) => c.notificationType === "activity_overdue" && c.metadata.activityId === "a2")).toHaveLength(1);
  });

  it("emits weekly review on configured weekday + time with stable key", () => {
    // 2026-12-04 is a Friday (weekday 5)
    const now = new Date("2026-12-04T17:30:00.000Z");
    const result = generateReminderCandidates({ now, preferences: prefs, userId, learnerId, activities: [] });
    const weekly = result.filter((c) => c.notificationType === "weekly_review_due");
    expect(weekly).toHaveLength(1);
    expect(weekly[0].idempotencyKey).toBe(`weekly_review_due:${userId}:2026-11-30`); // Monday of that week
  });

  it("filters in-app and email by preference", () => {
    const candidates = generateReminderCandidates({ now: new Date("2026-12-03T08:30:00.000Z"), preferences: prefs, userId, learnerId, activities: [] });
    expect(filterForInApp(candidates, { ...prefs, inAppEnabled: false })).toEqual([]);
    expect(filterForEmail(candidates, { ...prefs, emailEnabled: false })).toEqual([]);
    expect(filterForEmail(candidates, { ...prefs, emailEnabled: true, dailyPlanReminderEnabled: true }).length).toBeGreaterThan(0);
  });
});
