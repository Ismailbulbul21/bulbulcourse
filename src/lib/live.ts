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
