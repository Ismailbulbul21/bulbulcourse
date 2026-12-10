import type {
  LiveCategory,
  LiveClass,
  LiveLevel,
  LivePreferredTime,
  LiveRegistrationStatus,
} from "../types/db";

/** Somali day names, indexed 0 = Sunday … 6 = Saturday. */
export const DAY_NAMES = ["Axad", "Isniin", "Talaado", "Arbaco", "Khamiis", "Jimce", "Sabti"];

/** Order the week starts in Somalia: Saturday first. */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];

const MONTHS = [
  "Janaayo", "Febraayo", "Maarso", "Abriil", "May", "Juun",
  "Luuliyo", "Ogost", "Sebtembar", "Oktoobar", "Nofembar", "Desembar",
];

export const CATEGORY_LABEL: Record<LiveCategory, string> = {
  mobile: "Mobile App",
  web: "Website",
};

export const LEVEL_LABEL: Record<LiveLevel, string> = {
  beginner: "Bilow ah (weligay ma dhisin)",
  some: "Waxoogaa waan ka aqaan",
  experienced: "Horay ayaan u dhisay apps/websites",
};

export const TIME_LABEL: Record<LivePreferredTime, string> = {
  morning: "Subax",
  afternoon: "Galab",
  evening: "Habeen",
  any: "Wakhti kasta",
};

export const STATUS_LABEL: Record<LiveRegistrationStatus, string> = {
  pending: "Lacag sugaya",
  new: "Cusub",
  contacted: "La la xiriiray",
  paid: "Lacag bixiyay",
  cancelled: "La joojiyay",
};

/** "Sabti, Isniin, Arbaco" in week order. */
export function formatDays(days: number[]): string {
  return WEEK_ORDER.filter((d) => days.includes(d)).map((d) => DAY_NAMES[d]).join(", ");
}

/** "8:00 PM" from "20:00:00". */
export function formatTime(time: string | null): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** "14 Janaayo 2027" from "2027-01-14". */
export function formatDate(date: string | null): string {
  if (!date) return "";
  const [y, mo, d] = date.split("-").map(Number);
  return `${d} ${MONTHS[mo - 1]} ${y}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} daqiiqo`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hours = h === 1 ? "1 saac" : `${h} saac`;
  return m ? `${hours} iyo ${m} daqiiqo` : hours;
}

/** One line for the schedule, or null when nothing is decided yet. */
export function scheduleLine(c: LiveClass): string | null {
  const parts: string[] = [];
  if (c.class_days.length) parts.push(formatDays(c.class_days));
  if (c.start_time) parts.push(`${formatTime(c.start_time)} (waqtiga Soomaaliya)`);
  return parts.length ? parts.join(" · ") : null;
}

/** Link that opens a WhatsApp chat with a stored phone (digits only). */
export function whatsappChatUrl(phone: string): string {
  return `https://wa.me/${phone.replace(/[^0-9]/g, "")}`;
}

/** Short Somali day names, indexed 0 = Sunday … 6 = Saturday. */
export const DAY_SHORT = ["Axd", "Isn", "Tal", "Arb", "Kha", "Jim", "Sab"];

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Abr", "May", "Jun", "Lul", "Ogo", "Seb", "Okt", "Nof", "Des"];

/** { day: "15", month: "Des", year: "2026" } from "2026-12-15". */
export function dateParts(date: string): { day: string; month: string; year: string } {
  const [y, m, d] = date.split("-").map(Number);
  return { day: String(d), month: MONTH_SHORT[m - 1], year: String(y) };
}

/** "15 Des" from "2026-12-15". */
export function shortDate(date: string): string {
  const p = dateParts(date);
  return `${p.day} ${p.month}`;
}

/** Today's date in Somalia (UTC+3, no daylight saving) as yyyy-mm-dd. */
function todayInSomalia(): string {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Countdown text for the start date, or null when there is no date. */
export function startsIn(c: LiveClass): string | null {
  if (!c.start_date) return null;
  const days = Math.round(
    (Date.parse(`${c.start_date}T00:00:00Z`) - Date.parse(`${todayInSomalia()}T00:00:00Z`)) /
      86_400_000
  );
  if (days > 1) return `Wuxuu bilaabanayaa ${days} maalmood kadib`;
  if (days === 1) return "Wuxuu bilaabanayaa berri";
  if (days === 0) return "Wuxuu bilaabanayaa maanta";
  return "Fasalku wuu bilaabmay";
}

/** The class description as a learn list: one bullet per non-empty line. */
export function learnPoints(description: string): string[] {
  return description
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-•*✓✔]\s*/, "").trim())
    .filter(Boolean);
}

/** "1.5 saac" style length for the info tile. */
export function shortDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} daqiiqo`;
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} saac`;
}

/** Whole days from today (Somalia time) to the start date; null without a date. */
export function daysUntil(c: LiveClass): number | null {
  if (!c.start_date) return null;
  return Math.round(
    (Date.parse(`${c.start_date}T00:00:00Z`) - Date.parse(`${todayInSomalia()}T00:00:00Z`)) /
      86_400_000
  );
}

/** "Sab – Arb" when the days run in a row, otherwise "Sab, Isn, Arb". */
export function dayRange(days: number[]): string {
  const ordered = WEEK_ORDER.filter((d) => days.includes(d));
  if (ordered.length === 0) return "";
  const idx = ordered.map((d) => WEEK_ORDER.indexOf(d));
  const consecutive = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (consecutive && ordered.length > 2) {
    return `${DAY_SHORT[ordered[0]]} – ${DAY_SHORT[ordered[ordered.length - 1]]}`;
  }
  return ordered.map((d) => DAY_SHORT[d]).join(", ");
}
