export interface CalendarSchedulingPreferences {
  /** Weekday numbers allowed, 0 = Sunday … 6 = Saturday. */
  availableDays: number[];
  /** Minutes of work per available day (used to filter impossible sessions). */
  availableMinutesPerDay: number;
}

export const DEFAULT_SCHEDULING_PREFERENCES: CalendarSchedulingPreferences = {
  availableDays: [0, 1, 2, 3, 4, 5, 6],
  availableMinutesPerDay: 240,
};

function isoDate(date: Date): string { return date.toISOString().slice(0, 10); }

function weekdayOf(iso: string): number { return new Date(`${iso}T00:00:00.000Z`).getUTCDay(); }

/**
 * Distribute sequential activities across available weekdays from `startDate`.
 * One activity per available day (current template shape); `estimatedMinutes`
 * per activity never silently splits. Unavailable weekdays are skipped.
 * `availableMinutesPerDay` filters: activities longer than a day's capacity
 * are still scheduled (never dropped); splitting is out of scope.
 */
export function scheduleSequentialDates(input: {
  startDate: string;
  count: number;
  preferences?: Partial<CalendarSchedulingPreferences>;
  /** Estimated minutes per activity in order; used only for validation/output. */
  estimatedMinutes?: number[];
}): string[] {
  const prefs = { ...DEFAULT_SCHEDULING_PREFERENCES, ...input.preferences };
  const availableDays = prefs.availableDays.length ? prefs.availableDays : DEFAULT_SCHEDULING_PREFERENCES.availableDays;
  const start = new Date(`${input.startDate}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) throw new Error("Invalid start date.");
  const results: string[] = [];
  const cursor = new Date(start);
  let guard = 0;
  while (results.length < input.count && guard < 2000) {
    if (availableDays.includes(cursor.getUTCDay())) results.push(isoDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  if (results.length < input.count) throw new Error("No available scheduling days.");
  return results;
}

/** Detect activities whose effort exceeds daily capacity (honest warning). */
export function exceedsDailyCapacity(estimatedMinutes: number, preferences?: Partial<CalendarSchedulingPreferences>): boolean {
  const prefs = { ...DEFAULT_SCHEDULING_PREFERENCES, ...preferences };
  return estimatedMinutes > prefs.availableMinutesPerDay;
}
/**
 * Pack activities onto available weekdays up to `availableMinutesPerDay`.
 * Order preserved; never splits; an activity longer than a full day's
 * capacity is scheduled onto a fresh available day (flag separately with
 * `exceedsDailyCapacity`); it is never dropped.
 */
export function scheduleActivitiesWithCapacity(input: {
  startDate: string;
  activities: Array<{ estimatedMinutes: number }>;
  preferences?: Partial<CalendarSchedulingPreferences>;
}): string[] {
  const prefs = { ...DEFAULT_SCHEDULING_PREFERENCES, ...input.preferences };
  const availableDays = prefs.availableDays.length ? prefs.availableDays : DEFAULT_SCHEDULING_PREFERENCES.availableDays;
  const capacity = Math.max(1, prefs.availableMinutesPerDay);
  const start = new Date(`${input.startDate}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) throw new Error("Invalid start date.");
  const results: string[] = [];
  const cursor = new Date(start);
  let usedMinutesToday = 0;
  let guard = 0;
  let scheduledOnCurrentDay = false;

  function advanceToNextAvailableDay() {
    do { cursor.setUTCDate(cursor.getUTCDate() + 1); } while (!availableDays.includes(cursor.getUTCDay()));
    usedMinutesToday = 0;
    scheduledOnCurrentDay = false;
  }
  function findFirstAvailableDay() {
    while (!availableDays.includes(cursor.getUTCDay())) cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  findFirstAvailableDay();
  for (const activity of input.activities) {
    const minutes = Math.max(0, activity.estimatedMinutes);
    if (scheduledOnCurrentDay && usedMinutesToday + minutes > capacity) advanceToNextAvailableDay();
    results.push(isoDate(cursor));
    usedMinutesToday += minutes;
    scheduledOnCurrentDay = true;
    guard += 1;
    if (guard > 5000) throw new Error("Scheduling guard exceeded.");
  }
  return results;
}

