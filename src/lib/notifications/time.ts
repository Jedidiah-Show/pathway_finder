/** Timezone + quiet-hours helpers built on Intl (no external tz dependency). */

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  weekday: number; // 0 = Sunday
  isoDate: string; // yyyy-mm-dd in the target zone
  hm: string; // HH:mm in the target zone
}

const WEEKDAYS: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

function safeTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return timeZone;
  } catch {
    return "UTC";
  }
}

/** Break an instant into local parts in the given IANA timezone. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const tz = safeTimeZone(timeZone);
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  });
  const parts: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour === "24" ? "0" : parts.hour);
  const minute = Number(parts.minute);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday: WEEKDAYS[parts.weekday] ?? 0,
    isoDate: `${year}-${pad(month)}-${pad(day)}`,
    hm: `${pad(hour)}:${pad(minute)}`,
  };
}

function hmToMinutes(hm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hm.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Normalize a Postgres time / HH:mm string to HH:mm. */
export function normalizeHm(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const match = /^(\d{2}):(\d{2})/.exec(value.trim());
  return match ? `${match[1]}:${match[2]}` : fallback;
}

/**
 * Whether local `hm` has reached `target` (scheduler runs periodically; a
 * reminder fires once its scheduled time has passed and has not already fired).
 */
export function timeReached(hm: string, target: string): boolean {
  return hmToMinutes(hm) >= hmToMinutes(target);
}

/** Quiet hours support windows crossing midnight. */
export function isQuietHours(hm: string, start: string | null, end: string | null): boolean {
  if (!start || !end) return false;
  const t = hmToMinutes(hm);
  const s = hmToMinutes(start);
  const e = hmToMinutes(end);
  if (s === e) return false;
  if (s < e) return t >= s && t < e;
  return t >= s || t < e; // overnight window
}
