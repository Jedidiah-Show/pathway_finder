import { describe, expect, it } from "vitest";
import { exceedsDailyCapacity, scheduleActivitiesWithCapacity, scheduleSequentialDates } from "./schedule-activities";

describe("scheduleSequentialDates", () => {
  it("schedules one activity per consecutive available weekday", () => {
    // 2026-12-08 is a Tuesday
    const dates = scheduleSequentialDates({ startDate: "2026-12-08", count: 5, preferences: { availableDays: [1,2,3,4,5] } });
    // Tue,Wed,Thu,Fri,Mon
    expect(dates).toEqual(["2026-12-08","2026-12-09","2026-12-10","2026-12-11","2026-12-14"]);
  });

  it("skips unavailable weekdays", () => {
    const dates = scheduleSequentialDates({ startDate: "2026-12-08", count: 3, preferences: { availableDays: [1] } });
    expect(dates).toEqual(["2026-12-14","2026-12-21","2026-12-28"]); // Mondays
    const tuesdays = scheduleSequentialDates({ startDate: "2026-12-08", count: 2, preferences: { availableDays: [2] } });
    expect(tuesdays).toEqual(["2026-12-08","2026-12-15"]); // Tuesdays
  });

  it("defaults to all days", () => {
    expect(scheduleSequentialDates({ startDate: "2026-12-08", count: 3 })).toEqual(["2026-12-08","2026-12-09","2026-12-10"]);
  });

  it("rejects invalid start date", () => { expect(() => scheduleSequentialDates({ startDate: "nope", count: 1 })).toThrow(); });
});

describe("exceedsDailyCapacity", () => {
  it("flags sessions longer than daily availability", () => {
    expect(exceedsDailyCapacity(300, { availableMinutesPerDay: 240 })).toBe(true);
    expect(exceedsDailyCapacity(120, { availableMinutesPerDay: 240 })).toBe(false);
  });
});

describe("scheduleActivitiesWithCapacity", () => {
  it("packs shorter activities onto one day up to daily capacity", () => {
    // 2026-12-08 Tuesday; all days; capacity 120
    const dates = scheduleActivitiesWithCapacity({
      startDate: "2026-12-08",
      preferences: { availableMinutesPerDay: 120 },
      activities: [{ estimatedMinutes: 60 }, { estimatedMinutes: 60 }, { estimatedMinutes: 30 }],
    });
    expect(dates).toEqual(["2026-12-08","2026-12-08","2026-12-09"]);
  });

  it("moves to next available weekday when capacity exceeded + skips unavailable", () => {
    const dates = scheduleActivitiesWithCapacity({
      startDate: "2026-12-08", // Tuesday
      preferences: { availableDays: [1], availableMinutesPerDay: 240 }, // Mondays only
      activities: [{ estimatedMinutes: 60 }, { estimatedMinutes: 60 }],
    });
    expect(dates).toEqual(["2026-12-14","2026-12-14"]);
  });

  it("schedules oversized activities onto a fresh day without dropping", () => {
    const dates = scheduleActivitiesWithCapacity({
      startDate: "2026-12-08",
      preferences: { availableMinutesPerDay: 30 },
      activities: [{ estimatedMinutes: 90 }, { estimatedMinutes: 20 }],
    });
    expect(dates[0]).toBe("2026-12-08");
    expect(dates[1]).toBe("2026-12-09");
    expect(exceedsDailyCapacity(90, { availableMinutesPerDay: 30 })).toBe(true);
  });
});

