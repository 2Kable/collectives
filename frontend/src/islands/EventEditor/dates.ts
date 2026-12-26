import type { LocalDate, LocalDateTime } from "@/types/eventEditor";

const DAY_MS = 86_400_000;
const pad = (part: number) => String(part).padStart(2, "0");

/** Local calendar date of a "2027-01-16..." string, at midnight. */
export function parseDay(value: LocalDate | LocalDateTime): Date {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatDay(date: Date): LocalDate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(value: LocalDate | LocalDateTime, days: number): LocalDate {
  const date = parseDay(value);
  date.setDate(date.getDate() + days);
  return formatDay(date);
}

/** Number of calendar days from `from` to `to`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / DAY_MS);
}

export const timeOf = (value: LocalDateTime) => value.slice(11, 16);

/** "8h", "17h30" */
export function frenchTime(value: LocalDateTime): string {
  const [hours, minutes] = timeOf(value).split(":");
  return `${Number(hours)}h${minutes === "00" ? "" : minutes}`;
}

export function frenchDate(value: LocalDate | LocalDateTime, long = false): string {
  return parseDay(value).toLocaleDateString("fr-FR", {
    weekday: long ? "long" : "short",
    day: "numeric",
    month: long ? "long" : "short",
    year: "numeric",
  });
}
