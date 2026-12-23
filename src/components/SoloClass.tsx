import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { LiveService } from "../services/live.service";
import { SoloService, type SoloRequestFull } from "../services/solo.service";
import { useAuthStore } from "../stores/authStore";
import { CATEGORY_LABEL, formatDays, formatTime, shortDate } from "../lib/live";
import { DAY_PARTS, SOLO_MONTHS, dayPartLabel, monthsLabel, soloFinished, type Coded, type DayPart } from "../lib/solo";
import { formatPrice } from "./CourseCard";
import type { LiveCategory, LiveClass, SoloPlan } from "../types/db";
import "../solo.css";

const DRAFT_KEY = "solo-draft";

const money = (n: number, currency: string) => formatPrice(n, currency).replace(".00", "");

export function useSoloPlans() {
  return useQuery({ queryKey: ["solo-plans"], queryFn: () => SoloService.plans() });
}

export type SoloState = "new" | "approved" | "paying" | "paid";

/** The student's current 1-on-1 (or none), and where it stands. */
export function useMySolo() {
  const { user } = useAuthStore();
  const requests = useQuery({
    queryKey: ["my-solo", user?.id],
    queryFn: () => SoloService.requests(user!.id),
    enabled: Boolean(user),
  });
  const mine = useQuery({
    queryKey: ["my-live", user?.id],
    queryFn: () => LiveService.myClasses(),
    enabled: Boolean(user),
  });
  let current: { request: SoloRequestFull; state: SoloState; meetLink: string | null } | null = null;
  for (const r of requests.data ?? []) {
    const seat = mine.data?.find((m) => m.class_id === r.class_id);
    if (seat?.status === "paid") {
      if (soloFinished(r.live_classes)) continue;
      current = { request: r, state: "paid", meetLink: seat.meet_link };
    } else if (r.status === "new") {
      current = { request: r, state: "new", meetLink: null };
    } else if (r.status === "approved") {
      current = { request: r, state: seat?.status === "pending" ? "paying" : "approved", meetLink: null };
    }
    if (current) break;
  }
  return {
    current,
    pending: Boolean(user) && (requests.isPending || mine.isPending),
    error: requests.error ?? mine.error,
  };
}

/** "Macallin Gaar ah": one question per screen, then WhatsApp, then the plan with its price and the send button. */
export default function SoloClass({ plans, onPay }: { plans: SoloPlan[]; onPay: (cls: LiveClass) => void }) {
  const { current, pending, error } = useMySolo();
  const open = plans.filter((p) => p.is_open && p.price != null);

  if (error) return <div className="error-box">{(error as Error).message}</div>;
  if (pending) return <section className="sq" aria-busy="true" />;
  if (current) return <SoloStatus {...current} onPay={onPay} />;
  if (open.length) return <SoloQuiz open={open} />;
  return (
    <section className="sq">
      <h1>Macallin gaar ah ayaad heli doontaa dhawaan</h1>
      <p className="sq-foot">Hadda ma furna. Dib u soo eeg wax yar kadib.</p>
    </section>
  );
}

interface Draft {
  category?: LiveCategory;
  coded?: Coded;
  computer?: "yes" | "no";
  part?: DayPart;
  months?: (typeof SOLO_MONTHS)[number];
  phone?: string;
}

/** Answers are kept while the student goes to log in and comes back. */
function readDraft(): Draft {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "{}");
    return d && typeof d === "object" ? d : {};
  } catch {
    return {};
  }
}

interface Question {
  key: "category" | "coded" | "computer" | "part" | "months";
  title: string;
  options: { value: string; label: string; sub?: string; icon?: ReactNode }[];
}

const PhoneIcon = (
  <svg viewBox="0 0 24 24" aria-hidden>
    <rect x="6.5" y="2.5" width="11" height="19" rx="2.8" />
    <path d="M10.5 18.3h3" />
  </svg>
);
const LaptopIcon = (
  <svg viewBox="0 0 24 24" aria-hidden>
    <rect x="4" y="4.5" width="16" height="11" rx="2" />
    <path d="M2 19h20" />
  </svg>
);

/** No prices here: the price is shown once, with the plan at the end. */
function questions(open: SoloPlan[]): Question[] {
  return [
    {
      key: "category",
      title: "Maxaad rabtaa inaad barato?",
      options: [
        { value: "mobile", label: "Mobile App", sub: "App taleefan oo aad adigu leedahay", icon: PhoneIcon },
        { value: "web", label: "Website", sub: "Website shaqaynaya oo online ah", icon: LaptopIcon },
      ].filter((o) => open.some((p) => p.category === o.value)),
    },
    {
      key: "coded",
      title: "Hore ma u samaysay app ama website?",
      options: [
        { value: "no", label: "Maya", sub: "Waa markii iigu horraysay" },
        { value: "some", label: "In yar", sub: "Wax yar ayaan isku dayay" },
        { value: "yes", label: "Haa", sub: "Waan sameeyay" },
      ],
    },
    {
      key: "computer",
      title: "Ma haysataa computer?",
      options: [
        { value: "yes", label: "Haa" },
        { value: "no", label: "Maya" },
      ],
    },
    {
      key: "part",
      title: "Goorma ayaad wax baran kartaa?",
      options: DAY_PARTS.map((p) => ({ value: p.value, label: p.label, sub: p.hours })),
    },
    {
      key: "months",
      title: "Intee ayaad rabtaa inaad baranayso?",
      options: SOLO_MONTHS.map((m) => ({
        value: m,
        label: monthsLabel(Number(m)),
        sub: `${Number(m) * 4} toddobaad`,
      })),
    },
  ];
}

function SoloQuiz({ open }: { open: SoloPlan[] }) {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [d, setD] = useState<Draft>(readDraft);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const title = useRef<HTMLHeadingElement>(null);
  const moving = useRef(false);

  const qs = questions(open);
  const PHONE = qs.length;
  const PLAN = PHONE + 1;
  const phoneOk = (d.phone ?? "").replace(/[^0-9]/g, "").length >= 7;
  // The step is in the address, so the phone's back button goes one question back.
  // It never passes a question without a valid answer.
  const unanswered = qs.findIndex((q) => !q.options.some((o) => o.value === d[q.key]));
  const asked = Math.max(0, Math.min(PLAN, Math.floor(Number(params.get("s"))) || 0));
  const step = Math.min(asked, unanswered !== -1 ? unanswered : phoneOk ? PLAN : PHONE);
  const plan = open.find((p) => p.category === d.category);
  const months = Number(d.months ?? 1);
  const total = plan ? money(plan.price! * months, plan.currency) : "";

  useEffect(() => {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  }, [d]);

  const first = useRef(true);
  useEffect(() => {
    moving.current = false;
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, [step]);

  function go(to: number) {
    setError(null);
    setParams(to ? { s: String(to) } : {});
  }
  function answer(key: Question["key"], value: string) {
    if (moving.current) return;
    moving.current = true;
    setD((old) => ({ ...old, [key]: value }));
    // Long enough to see the choice light up.
    window.setTimeout(() => go(step + 1), 180);
  }

  const send = useMutation({
    mutationFn: (readyToPay: boolean) =>
      SoloService.send({
        category: d.category!,
        coded: d.coded!,
        hasComputer: d.computer === "yes",
        dayPart: d.part!,
        months,
        readyToPay,
        phone: d.phone ?? "",
      }),
    onSuccess: async () => {
      sessionStorage.removeItem(DRAFT_KEY);
      await queryClient.invalidateQueries({ queryKey: ["my-solo"] });
      window.scrollTo(0, 0);
    },
    onError: (e) => setError((e as Error).message),
  });
  function savePhone(e: FormEvent) {
    e.preventDefault();
    if (!phoneOk) return setError("Qor lambarkaaga WhatsApp.");
    go(PLAN);
  }

  const back = (
    <button type="button" className="sq-back" onClick={() => go(step - 1)}>
      ← Dib u noqo
    </button>
  );

  if (step === PHONE) {
    return (
      <Sheet title="WhatsApp-kaaga?" titleRef={title}>
        <form onSubmit={savePhone} noValidate>
          <p>Ismail ayaa WhatsApp kugula soo xiriiri doona si aad maalmaha iyo saacadda isula ogolaataan.</p>
          <label>
            Lambarka WhatsApp
            <input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={20}
              placeholder="61 234 5678"
              value={d.phone ?? ""}
              onChange={(e) => {
                setD({ ...d, phone: e.target.value });
                setError(null);
              }}
            />
          </label>
          {error && <div className="error-box" role="alert">{error}</div>}
          <button type="submit" className="sq-go">Sii wad</button>
        </form>
        {back}
      </Sheet>
    );
  }

  if (step === PLAN && plan) {
    const from = `/live?s=${PLAN}`;
    return (
      <Sheet title="Qorshahaagu waa diyaar" titleRef={title}>
        <Teacher />
        <dl>
          <Row k="Casharka" v={CATEGORY_LABEL[plan.category]} />
          <Row k="Muddada" v={monthsLabel(months)} />
          <Row k="Toddobaadkii" v="4 maalmood × 1.5 saac" />
          <Row k="Waqtiga" v={dayPartLabel(d.part ?? null)} />
          <Row k="WhatsApp" v={(d.phone ?? "").trim()} />
          {months > 1 && <Row k="Bishii" v={money(plan.price!, plan.currency)} />}
          <Row k={months > 1 ? "Wadarta" : "Bishii"} v={total} big />
        </dl>
        {error && <div className="error-box" role="alert">{error}</div>}
        {user ? (
          <>
            <h2>Diyaar ma u tahay inaad bixiso {total}?</h2>
            <button type="button" className="sq-go" disabled={send.isPending} onClick={() => send.mutate(true)}>
              {send.isPending ? "Waa la dirayaa…" : "Haa, dir codsiga"}
            </button>
            <button type="button" className="sq-go sq-go-2" disabled={send.isPending} onClick={() => send.mutate(false)}>
              Wali maya, ila soo hadal
            </button>
            <p className="sq-note">Hadda lacag ma bixinaysid, marka waqtiga la xaqiijiyo ayaad bixinaysaa.</p>
          </>
        ) : (
          <>
            <Link to="/signup" state={{ from }} className="sq-go">Samee akoon oo dir</Link>
            <Link to="/login" state={{ from }} className="sq-back">Akoon ma leedahay? Gal</Link>
          </>
        )}
        {back}
      </Sheet>
    );
  }

  const q = qs[Math.min(step, qs.length - 1)];
  return (
    <section className="sq">
      <div className="sq-bar" role="img" aria-label={`Su'aal ${step + 1} / ${qs.length}`}>
        {qs.map((x, i) => (
          <i key={x.key} className={i <= step ? "on" : ""} />
        ))}
      </div>
      <h1 ref={title} tabIndex={-1}>{q.title}</h1>
      <div className="sq-answers" key={q.key}>
        {q.options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={d[q.key] === o.value}
            onClick={() => answer(q.key, o.value)}
          >
            {o.icon && <i>{o.icon}</i>}
            <span>
              <b>{o.label}</b>
              {o.sub && <small>{o.sub}</small>}
            </span>
          </button>
        ))}
      </div>
      <div className="sq-foot">{step === 0 ? "Adiga iyo macallinka oo keliya, 1-1" : back}</div>
    </section>
  );
}

function Sheet({ title, titleRef, children }: { title: string; titleRef?: React.Ref<HTMLHeadingElement>; children: ReactNode }) {
  return (
    <section className="sq sq-sheet">
      <header>
        <h1 ref={titleRef} tabIndex={-1}>{title}</h1>
      </header>
      <div className="sq-body">{children}</div>
    </section>
  );
}

function Teacher() {
  return (
    <div className="sq-teacher">
      <img src="/teacher.jpg" alt="" width={64} height={64} />
      <span>
        <b>Ismail Bulbul</b>
        <small>Adiga iyo isaga oo keliya</small>
      </span>
    </div>
  );
}

function Row({ k, v, big }: { k: string; v: string; big?: boolean }) {
  return (
    <div className={big ? "big" : undefined}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

const STATUS: Record<SoloState, { title: string; text: string }> = {
  new: { title: "Codsigaaga waa la helay", text: "Ismail ayaa WhatsApp kugula soo xiriiri doona. Marka waqtiga la xaqiijiyo, halkan ayaad ka bixin doontaa." },
  approved: { title: "Waqtigaaga waa la xaqiijiyay", text: "Bixi lacagta si aad u bilowdo." },
  paying: { title: "Lacag bixintaadu way socotaa", text: "Ansixi codsiga taleefankaaga. Haddii aad joojisay, 10 daqiiqo kadib mar kale isku day." },
  paid: { title: "Fasalkaagu waa diyaar", text: "Linkiga Google Meet halkan ayuu kaaga soo muuqan doonaa ka hor fasalka." },
};

function SoloStatus({
  request: r,
  state,
  meetLink,
  onPay,
}: {
  request: SoloRequestFull;
  state: SoloState;
  meetLink: string | null;
  onPay: (cls: LiveClass) => void;
}) {
  const queryClient = useQueryClient();
  const cls = r.live_classes;
  const cancel = useMutation({
    mutationFn: () => SoloService.close(r.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["my-solo"] }),
  });
  const price = money(r.price, r.currency);

  return (
    <Sheet title={STATUS[state].title}>
      {!meetLink && <p>{STATUS[state].text}</p>}
      <Teacher />
      <dl>
        <Row k="Casharka" v={CATEGORY_LABEL[r.category]} />
        {r.class_days && r.start_time ? (
          <>
            <Row k="Maalmaha" v={formatDays(r.class_days)} />
            <Row k="Saacadda" v={`${formatTime(r.start_time)} (Soomaaliya)`} />
          </>
        ) : (
          <Row k="Waqtiga" v={dayPartLabel(r.day_part)} />
        )}
        {cls?.start_date && <Row k="Bilow" v={shortDate(cls.start_date)} />}
        <Row k="Muddada" v={monthsLabel(r.months)} />
        <Row k={r.months > 1 ? "Wadarta" : "Bishii"} v={price} big />
      </dl>

      {state === "approved" && cls && (
        <button type="button" className="sq-go" onClick={() => onPay(cls)}>Bixi {price}</button>
      )}
      {state === "paid" && meetLink && (
        <a className="sq-go" href={meetLink} target="_blank" rel="noreferrer">Gal fasalka</a>
      )}
      {cancel.error && <div className="error-box">{(cancel.error as Error).message}</div>}
      {(state === "new" || state === "approved") && (
        <button
          type="button"
          className="sq-back"
          disabled={cancel.isPending}
          onClick={() => window.confirm("Ma hubtaa inaad joojiso codsiga?") && cancel.mutate()}
        >
          Jooji codsiga
        </button>
      )}
    </Sheet>
  );
}

/** Dashboard row for the student's 1-on-1. */
export function MySoloRow() {
  const { current } = useMySolo();
  if (!current) return null;
  const { request: r, state, meetLink } = current;
  const text = { new: "Codsi la sugayo", approved: "Waa la xaqiijiyay, lacagta bixi", paying: "Lacag sugaya", paid: "Waa diyaar" }[state];
  const when = r.class_days && r.start_time ? `${formatDays(r.class_days)} · ${formatTime(r.start_time)}` : dayPartLabel(r.day_part);
  return (
    <section className="lv-my">
      <h2>Macallinkayga gaar ah</h2>
      <div className="card lv-my-row">
        <div>
          <Link to="/live"><b>{CATEGORY_LABEL[r.category]} · 1-1</b></Link>
          <p className="muted">{when} · {text}</p>
        </div>
        {meetLink ? (
          <a className="btn btn-primary" href={meetLink} target="_blank" rel="noreferrer">Gal fasalka</a>
        ) : (
          <Link className="btn btn-secondary" to="/live">{state === "approved" ? "Bixi" : "Fiiri"}</Link>
        )}
      </div>
    </section>
  );
}
