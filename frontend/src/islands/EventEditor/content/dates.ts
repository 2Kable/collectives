import type { LocalDate } from "@/types/eventEditor";

export function toDate(value: LocalDate | null): Date | null {
  if (!value) {
    return null;
  }
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function toLocalDate(date: Date): LocalDate {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "sam. 16 janv. 2027" */
export function frenchDate(value: string): string {
  return (toDate(value) as Date).toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Days from one date to another, ignoring the time of day. */
export function daysBetween(from: string, to: string): number {
  return Math.round(((toDate(to) as Date).getTime() - (toDate(from) as Date).getTime()) / 864e5);
}

export function shiftDate(value: LocalDate | null, days: number): LocalDate | null {
  const date = toDate(value);
  if (!date) {
    return null;
  }
  date.setDate(date.getDate() + days);
  return toLocalDate(date);
}
