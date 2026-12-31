// Calendar months of the "Data and trends" module. Pure, unit-tested in period.test.ts.
//
// Every export and every series is cut by whole calendar months of the facility's time zone,
// never by free dates: two exports over overlapping periods then contain the very same monthly
// cells, so subtracting one from the other reveals nothing more (docs/adr/0013).

import { FACILITY_TIME_ZONE } from "@/lib/maternity/input";

// "2026-05"
export type MonthKey = string;

export const MAX_PERIOD_MONTHS = 24;

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

const monthFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: FACILITY_TIME_ZONE, year: "numeric", month: "2-digit" });

// The facility-local month an instant falls in.
export function monthKeyOf(at: Date): MonthKey {
  return monthFormatter.format(at);
}

export function isMonthKey(value: unknown): value is MonthKey {
  return typeof value === "string" && MONTH_PATTERN.test(value);
}

function monthIndex(month: MonthKey): number {
  const [, year, monthOfYear] = MONTH_PATTERN.exec(month)!;
  return Number(year) * 12 + Number(monthOfYear) - 1;
}

function monthFromIndex(index: number): MonthKey {
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export interface Period {
  from: MonthKey;
  to: MonthKey;
  // Every month of the period, oldest first.
  months: MonthKey[];
}

export type PeriodError = "invalid_period" | "period_too_long" | "period_in_future";

// A period from the request: both months valid, in order, not after the current month and
// no longer than MAX_PERIOD_MONTHS.
export function parsePeriod(from: unknown, to: unknown, now: Date): Period | PeriodError {
  if (!isMonthKey(from) || !isMonthKey(to)) return "invalid_period";
  const first = monthIndex(from);
  const last = monthIndex(to);
  if (first > last) return "invalid_period";
  if (last > monthIndex(monthKeyOf(now))) return "period_in_future";
  if (last - first + 1 > MAX_PERIOD_MONTHS) return "period_too_long";
  return { from, to, months: Array.from({ length: last - first + 1 }, (_, i) => monthFromIndex(first + i)) };
}

// The `count` months ending with the current one.
export function lastMonths(count: number, now: Date): Period {
  const last = monthIndex(monthKeyOf(now));
  const months = Array.from({ length: count }, (_, i) => monthFromIndex(last - count + 1 + i));
  return { from: months[0], to: months[months.length - 1], months };
}

// UTC bounds that surely contain the period in any time zone (one day of margin on each
// side). Rows are then kept by `monthKeyOf`, which is what decides: the margin only spares
// an offset computation.
export function queryBounds(period: Period): { gte: Date; lt: Date } {
  const DAY_MS = 86_400_000;
  const [fromYear, fromMonth] = period.from.split("-").map(Number);
  const [toYear, toMonth] = period.to.split("-").map(Number);
  return {
    gte: new Date(Date.UTC(fromYear, fromMonth - 1, 1) - DAY_MS),
    lt: new Date(Date.UTC(toYear, toMonth, 1) + DAY_MS),
  };
}

export function isInPeriod(period: Period, at: Date): boolean {
  const month = monthKeyOf(at);
  return month >= period.from && month <= period.to;
}
