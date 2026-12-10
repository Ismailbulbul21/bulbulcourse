import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import "../live-cards.css";
import { formatPrice } from "./CourseCard";
import { CATEGORY_LABEL, dayRange, daysUntil, formatTime, shortDate, shortDuration } from "../lib/live";
import type { LiveClass } from "../types/db";

/** Live class card in the course-card layout (the "Fudud" design). */

export interface CardProps {
  cls: LiveClass;
  taken: number;
  cover: string | null;
  onRegister: () => void;
}

function facts(cls: LiveClass, taken: number) {
  const seatsLeft = Math.max(0, cls.seats - taken);
  const days = daysUntil(cls);
  const date = cls.start_date ? shortDate(cls.start_date).split(" ") : null;
  return {
    title: cls.title.replace(/\s+/g, " ").trim(),
    category: CATEGORY_LABEL[cls.category],
    color: cls.category === "mobile" ? "109 74 255" : "37 132 255",
    seatsLeft,
    full: seatsLeft === 0,
    open: cls.registration_open,
    filled: Math.min(100, Math.round((Math.min(taken, cls.seats) / cls.seats) * 100)),
    day: date ? date[0] : "?",
    month: date ? date[1] : "Dhawaan",
    shortDate: cls.start_date ? shortDate(cls.start_date) : "Dhawaan",
    time: cls.start_time ? formatTime(cls.start_time) : "Dhawaan",
    days: dayRange(cls.class_days) || "Dhawaan",
    length: shortDuration(cls.duration_minutes),
    weeks: cls.weeks ? `${cls.weeks} toddobaad` : null,
    countdown:
      days === null ? null : days > 1 ? `${days} maalmood kadib` : days === 1 ? "Berri" : days === 0 ? "Maanta" : null,
    price: formatPrice(cls.price ?? 0, cls.currency),
    cta: !cls.registration_open ? "Waa xiran tahay" : seatsLeft === 0 ? "Liiska sugitaanka" : "Is diiwaangeli",
  };
}
type Facts = ReturnType<typeof facts>;

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg className="lc-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}
const I = {
  arrow: () => <Svg><path d="M5 12h14M13 6l6 6-6 6" /></Svg>,
};

function Cover({ f, cover, children }: { f: Facts; cover: string | null; children?: ReactNode }) {
  return (
    <div className="lc-cover">
      {cover ? (
        <img src={cover} alt="" loading="lazy" />
      ) : (
        <div className="lc-cover-fallback">{f.category}</div>
      )}
      {children}
    </div>
  );
}

function Button({ f, onRegister, className = "" }: { f: Facts; onRegister: () => void; className?: string }) {
  return (
    <button type="button" className={`lc-btn ${className} ${f.full ? "lc-btn-wait" : ""}`} disabled={!f.open} onClick={onRegister}>
      {f.cta}
      {f.open && <I.arrow />}
    </button>
  );
}

const style = (f: Facts) => ({ "--c": f.color }) as CSSProperties;

export default function LiveClassCard({ cls, taken, cover, onRegister }: CardProps) {
  const f = facts(cls, taken);
  return (
    <article className="lc lc5" style={style(f)}>
      <Link to={`/live/${cls.id}`} className="lc-cover-link" tabIndex={-1} aria-hidden>
        <Cover f={f} cover={cover}>
          <span className="lc5-date"><b>{f.day}</b>{f.month}</span>
          <span className="lc5-live">● Toos</span>
        </Cover>
      </Link>
      <div className="lc-body">
        <h3><Link to={`/live/${cls.id}`}>{f.title}</Link></h3>
        <p className="lc5-line">
          {f.days} · {f.time}
          {f.weeks ? ` · ${f.weeks}` : ""}
        </p>
        <p className={`lc5-seats ${f.full ? "lc5-seats-full" : ""}`}>
          {f.full ? "Kuraasta way buuxsantay" : `${f.seatsLeft} kursi ayaa haray`}
          {f.countdown ? ` · ${f.countdown}` : ""}
        </p>
        <div className="lc5-foot">
          <span className="lc5-price">{f.price}</span>
          <Button f={f} onRegister={onRegister} className="lc5-btn" />
        </div>
      </div>
    </article>
  );
}
