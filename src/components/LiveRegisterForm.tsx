import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import type { LiveLevel } from "../types/db";
import { PAYMENT_CHANNELS } from "../schemas/course.schema";

export type PaymentChannel = (typeof PAYMENT_CHANNELS)[number]["value"];

/** Everything the sign-up form needs; the page keeps the state and does the saving. */
export interface RegisterFormProps {
  title: string;
  dateLine: string;
  price: string;
  /** True when the class costs money and has free seats. */
  paid: boolean;
  /** True when the class is full: a free place on the waiting list. */
  full: boolean;
  level: LiveLevel | "";
  setLevel: (l: LiveLevel) => void;
  channel: PaymentChannel;
  setChannel: (c: PaymentChannel) => void;
  number: string;
  setNumber: (n: string) => void;
  error: string | null;
  pending: boolean;
  onSubmit: (e: FormEvent) => void;
}

export const LEVELS: { value: LiveLevel; bars: number; title: string; sub: string }[] = [
  { value: "beginner", bars: 1, title: "Waan bilaabayaa", sub: "Weligay app ama website ma samayn" },
  { value: "some", bars: 2, title: "Wax yar ayaan aqaan", sub: "Waan isku dayay, wali waan baranayaa" },
  { value: "experienced", bars: 3, title: "Khibrad ayaan leeyahay", sub: "Horay ayaan u sameeyay apps ama websites" },
];

const CHANNEL_COLOR: Record<PaymentChannel, string> = {
  EVC: "22 163 74",
  ZAAD: "234 88 12",
  SAHAL: "37 99 235",
  EDAHAB: "202 138 4",
  CARD: "79 70 229",
};

function channelInfo(c: PaymentChannel) {
  return PAYMENT_CHANNELS.find((x) => x.value === c) ?? PAYMENT_CHANNELS[0];
}

/** Three rising bars; `bars` of them filled, like a signal-strength icon. */
function LevelIcon({ bars }: { bars: number }) {
  return (
    <svg className="rf-lvl-icon" viewBox="0 0 24 24" aria-hidden>
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={3 + i * 7}
          y={15 - i * 5}
          width="5"
          height={6 + i * 5}
          rx="1.5"
          className={i < bars ? "on" : ""}
        />
      ))}
    </svg>
  );
}

function LevelSelect({ value, onChange }: { value: LiveLevel | ""; onChange: (l: LiveLevel) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = LEVELS.find((l) => l.value === value);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div className={`rf-select ${open ? "open" : ""}`} ref={ref}>
      <button
        type="button"
        className={`rf-select-btn ${current ? "has" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Heerkaaga"
        onClick={() => setOpen((o) => !o)}
      >
        {current ? (
          <>
            <LevelIcon bars={current.bars} />
            <span>
              <b>{current.title}</b>
              <small>{current.sub}</small>
            </span>
          </>
        ) : (
          <span className="rf-select-ph">Dooro heerkaaga…</span>
        )}
        <svg className="rf-select-caret" viewBox="0 0 24 24" aria-hidden>
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ul className="rf-select-list" role="listbox" aria-label="Heerkaaga">
          {LEVELS.map((l) => (
            <li key={l.value}>
              <button
                type="button"
                role="option"
                aria-selected={value === l.value}
                className={value === l.value ? "on" : ""}
                onClick={() => {
                  onChange(l.value);
                  setOpen(false);
                }}
              >
                <LevelIcon bars={l.bars} />
                <span>
                  <b>{l.title}</b>
                  <small>{l.sub}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function LiveRegisterForm(p: RegisterFormProps) {
  // Card: no number box at all — the card is typed on Sifalo's secure page.
  const askNumber = !(p.paid && p.channel === "CARD");
  const numberLabel = p.paid ? `Lambarka ${channelInfo(p.channel).label}` : "Lambarka taleefankaaga";
  const label = p.pending
    ? p.paid
      ? "Sugaya ansixinta…"
      : "Waa la dirayaa…"
    : p.full
      ? "Ku biir liiska sugitaanka"
      : p.paid
        ? `Bixi ${p.price}`
        : "Is diiwaangeli";

  return (
    <form className="rf rf1" onSubmit={p.onSubmit} noValidate>
      <div className="rf1-head">
        <b>{p.title}</b>
        <span>
          {p.dateLine}
          {p.paid && <em>{p.price}</em>}
        </span>
      </div>

      <p className="rf-label">Heerkaaga barashada</p>
      <LevelSelect value={p.level} onChange={p.setLevel} />

      {p.paid && (
        <>
          <p className="rf-label">Ku bixi</p>
          <div className="rf1-pays" role="radiogroup" aria-label="Habka lacag bixinta">
            {PAYMENT_CHANNELS.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={p.channel === c.value}
                className={p.channel === c.value ? "on" : ""}
                style={{ "--pc": CHANNEL_COLOR[c.value] } as CSSProperties}
                onClick={() => p.setChannel(c.value)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </>
      )}

      {askNumber && (
        <>
      <p className="rf-label">{numberLabel}</p>
      <input
        className="rf1-input"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder={p.paid ? channelInfo(p.channel).placeholder : "61 234 5678"}
        maxLength={20}
        value={p.number}
        onChange={(e) => p.setNumber(e.target.value)}
        aria-label={numberLabel}
      />
        </>
      )}

      {p.error && <div className="error-box">{p.error}</div>}
      {p.paid && p.channel === "CARD" && !p.pending && (
        <p className="rf-wait">🔒 Marka aad riixdo "Bixi", waxaa lagu geyn doonaa bogga ammaan ah ee Sifalo Pay. Halkaas ayaad ku gelin doontaa lambarka kaarkaaga (Visa / Mastercard).</p>
      )}
      {p.pending && p.paid && (
        <p className="rf-wait">
          {p.channel === "CARD"
            ? "🔒 Bogga kaarka ayaa la furayaa…"
            : "📱 Codsi ayaa taleefankaaga u soo diray. Geli PIN-kaaga si aad u ansixiso."}
        </p>
      )}
      <button type="submit" className={`rf-go ${p.full ? "rf-go-wait" : ""}`} disabled={p.pending}>
        {label}
      </button>
    </form>
  );
}
