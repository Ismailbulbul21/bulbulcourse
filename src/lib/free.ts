import type { FreeLesson } from "../types/db";
import { DAY_NAMES } from "./live";

/** Somalia is UTC+3 all year. */
const OFFSET = 3 * 3_600_000;

/** { date: "2027-01-02", time: "19:00", day: "Sabti" } in Somalia time. */
export function somaliaTime(iso: string): { date: string; time: string; day: string } {
  const d = new Date(Date.parse(iso) + OFFSET);
  const s = d.toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16), day: DAY_NAMES[d.getUTCDay()] };
}

export const fromSomalia = (date: string, time: string) => `${date}T${time}:00+03:00`;

export function lessonState(l: FreeLesson, now = Date.now()): "upcoming" | "running" | "ended" {
  const start = Date.parse(l.starts_at);
  if (now < start) return "upcoming";
  return now <= start + l.duration_minutes * 60_000 ? "running" : "ended";
}

/** "maanta", "berri" or "3 maalmood kadib". */
export function timeLeft(l: FreeLesson, now = Date.now()): string {
  const day = (ms: number) => Math.floor((ms + OFFSET) / 86_400_000);
  const days = day(Date.parse(l.starts_at)) - day(now);
  return days <= 0 ? "maanta" : days === 1 ? "berri" : `${days} maalmood kadib`;
}
