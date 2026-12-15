import type { CSSProperties, FormEvent } from "react";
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
  channel: PaymentChannel;
  setChannel: (c: PaymentChannel) => void;
  number: string;
  setNumber: (n: string) => void;
  error: string | null;
  pending: boolean;
  onSubmit: (e: FormEvent) => void;
}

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
