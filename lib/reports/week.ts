// ISO 8601 weeks ("2026W52": Monday to Sunday, week 1 holds 4 January) for the internal weekly
// activity report (docs/adr/0024). Pure, unit-tested in week.test.ts. Days are UTC days, like the
// months of the RMA (periodToDateRange).

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK = /^(\d{4})W(0[1-9]|[1-4]\d|5[0-3])$/;

// Monday of the ISO week 1 of a year: the Monday of the week that holds 4 January.
function firstMonday(year: number): number {
  const jan4 = Date.UTC(year, 0, 4);
  return jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY_MS;
}

export interface WeekRange {
  // Monday 00:00 UTC, included.
  start: Date;
  // The next Monday 00:00 UTC, excluded.
  end: Date;
}

// The days of a week, or null when the text is not a week that exists (a year has 52 or 53 weeks).
export function parseWeekPeriod(period: unknown): WeekRange | null {
  const match = typeof period === "string" ? WEEK.exec(period) : null;
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  if (year < 2000 || year > 2100) return null;
  const start = firstMonday(year) + (week - 1) * 7 * DAY_MS;
  if (start >= firstMonday(year + 1)) return null; // week 53 of a 52-week year
  return { start: new Date(start), end: new Date(start + 7 * DAY_MS) };
}

// The ISO week a moment falls in. Around New Year the ISO year differs from the calendar year.
export function weekPeriodOf(date: Date): string {
  const time = date.getTime();
  let year = date.getUTCFullYear();
  if (time < firstMonday(year)) year -= 1;
  else if (time >= firstMonday(year + 1)) year += 1;
  const week = Math.floor((time - firstMonday(year)) / (7 * DAY_MS)) + 1;
  return `${year}W${String(week).padStart(2, "0")}`;
}

// The last week that is over.
export const previousWeekPeriod = (now = new Date()): string => weekPeriodOf(new Date(now.getTime() - 7 * DAY_MS));
