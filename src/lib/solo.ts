import type { LiveClass, SoloRequest } from "../types/db";

/** "Macallin Gaar ah" plan: the database checks the same rules (solo_schedule_ok). */
export const SOLO_DAYS = 4;
export const SOLO_MONTHS = ["1", "2", "3"] as const;
export const monthsLabel = (n: number) => (n === 1 ? "1 bil" : `${n} bilood`);

export type DayPart = NonNullable<SoloRequest["day_part"]>;
export type Coded = NonNullable<SoloRequest["coded"]>;

export const DAY_PARTS: { value: DayPart; label: string; hours: string; first: string }[] = [
  { value: "morning", label: "Subax", hours: "8:00 – 12:00", first: "08:00" },
  { value: "afternoon", label: "Galab", hours: "2:00 – 6:00", first: "14:00" },
  { value: "evening", label: "Habeen", hours: "7:00 – 10:00", first: "19:00" },
];
export const dayPartLabel = (p: DayPart | null) => DAY_PARTS.find((x) => x.value === p)?.label ?? "—";

/** Start times the admin can give: every half hour, 8:00 to 20:30 (Somalia time). */
export const SOLO_TIMES = Array.from({ length: 26 }, (_, i) => {
  const m = 8 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${m % 60 ? "30" : "00"}`;
});

/** True once the last week is over, so the student can ask again. */
export function soloFinished(cls: LiveClass | null): boolean {
  const startDate = cls?.start_date;
  if (!startDate) return false;
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000;
  return days >= (cls.weeks ?? 4) * 7;
}
