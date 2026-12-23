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
import { AppArt, BuiltArt, ComputerArt, MonthArt, NoComputerArt, PartArt, WebArt } from "./SoloArt";
import "../solo.css";

const DRAFT_KEY = "solo-draft";

const money = (n: number, currency: string) => formatPrice(n, currency).replace(".00", "");

export function useSoloPlans() {
  return useQuery({ queryKey: ["solo-plans"], queryFn: () => SoloService.plans() });
}

/**
 * new: sent, not paid · paying: waiting for the PIN · waiting: paid, no days yet
 * approved: days set, not paid · paid: days set and paid · declined: the admin said no
 */
export type SoloState = "new" | "approved" | "paying" | "waiting" | "paid" | "declined";

/** The student's current 1-on-1 (or none), and where it stands. */
export function useMySolo() {
  const { user } = useAuthStore();
  const requests = useQuery({
    queryKey: ["my-solo", user?.id],
    queryFn: () => SoloService.requests(user!.id),
    enabled: Boolean(user),
    // The answer shows up by itself while the student waits.
    refetchInterval: (q) => (q.state.data?.some((r) => r.status === "new") ? 30_000 : false),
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
      const ready = r.status === "approved";
      current = { request: r, state: ready ? "paid" : "waiting", meetLink: ready ? seat.meet_link : null };
    } else if (r.status === "new" || r.status === "approved") {
      current = { request: r, state: seat?.status === "pending" ? "paying" : r.status, meetLink: null };
    } else if (r.status === "declined") {
      current = { request: r, state: "declined", meetLink: null };
    }
    if (current) break;
  }
  return {
    current,
    pending: Boolean(user) && (requests.isPending || mine.isPending),
    error: requests.error ?? mine.error,
  };
}

/** "Macallin Gaar ah": one question per screen, then name and WhatsApp, then the plan with its price and the pay button. */
export default function SoloClass({ plans, onPay }: { plans: SoloPlan[]; onPay: (cls: LiveClass) => void }) {
  const { current, pending, error } = useMySolo();
  const [params] = useSearchParams();
  // After a "no" the student can start again; ?s= means they already did.
  const [again, setAgain] = useState(false);
  const restarted = current?.state === "declined" && (again || params.has("s"));
  const open = plans.filter((p) => p.is_open && p.price != null);

  if (error) return <div className="error-box">{(error as Error).message}</div>;
  if (pending) return <section className="sq" aria-busy="true" />;
  if (current && !restarted) {
    return <SoloStatus {...current} onPay={onPay} onAgain={open.length ? () => setAgain(true) : undefined} />;
  }
  if (open.length) return <SoloQuiz open={open} onPay={onPay} />;
  return (
    <section className="sq">
      <div className="sq-head">
        <h1>Macallin gaar ah ayaad heli doontaa dhawaan</h1>
        <p>Hadda ma furna. Dib u soo eeg wax yar kadib.</p>
      </div>
    </section>
  );
}

interface Draft {
  category?: LiveCategory;
  coded?: Coded;
  computer?: "yes" | "no";
  part?: DayPart;
  months?: (typeof SOLO_MONTHS)[number];
  name?: string;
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
  options: { value: string; label: string; sub?: string; art: ReactNode }[];
}

/** No prices here: the price is shown once, with the plan at the end. */
function questions(open: SoloPlan[]): Question[] {
  return [
    {
      key: "category",
      title: "Maxaad rabtaa inaad samayso?",
      options: [
        { value: "mobile", label: "Mobile App", sub: "App taleefan oo aad adigu leedahay", art: AppArt },
        { value: "web", label: "Website", sub: "Website shaqaynaya oo online ah", art: WebArt },
      ].filter((o) => open.some((p) => p.category === o.value)),
    },
    {
      key: "coded",
      title: "Hore ma u samaysay app ama website?",
      options: [
        { value: "no", label: "Maya", sub: "Waa markii iigu horraysay", art: BuiltArt[0] },
        { value: "some", label: "In yar", sub: "Wax yar ayaan isku dayay", art: BuiltArt[1] },
        { value: "yes", label: "Haa", sub: "Waan sameeyay", art: BuiltArt[2] },
      ],
    },
    {
      key: "computer",
      title: "Ma haysataa computer?",
      options: [
        { value: "yes", label: "Haa", art: ComputerArt },
        { value: "no", label: "Maya", art: NoComputerArt },
      ],
    },
    {
      key: "part",
      title: "Goorma ayaad wax baran kartaa?",
      options: DAY_PARTS.map((p) => ({ value: p.value, label: p.label, sub: p.hours, art: PartArt[p.value] })),
    },
    {
      key: "months",
      title: "Intee ayaad rabtaa inaad baranayso?",
      options: SOLO_MONTHS.map((m) => ({
        value: m,
        label: monthsLabel(Number(m)),
        sub: `${Number(m) * 4} toddobaad`,
        art: MonthArt(m),
      })),
    },
  ];
}

function SoloQuiz({ open, onPay }: { open: SoloPlan[]; onPay: (cls: LiveClass) => void }) {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [d, setD] = useState<Draft>(readDraft);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const title = useRef<HTMLHeadingElement>(null);
  const moving = useRef(false);

  const qs = questions(open);
  const CONTACT = qs.length;
  const PLAN = CONTACT + 1;
  const phoneOk = (d.phone ?? "").replace(/[^0-9]/g, "").length >= 7;
  const nameOk = (d.name ?? "").trim().length >= 2;
  // The step is in the address, so the phone's back button goes one question back.
  // It never passes a question without a valid answer.
  const unanswered = qs.findIndex((q) => !q.options.some((o) => o.value === d[q.key]));
  const asked = Math.max(0, Math.min(PLAN, Math.floor(Number(params.get("s"))) || 0));
  const step = Math.min(asked, unanswered !== -1 ? unanswered : nameOk && phoneOk ? PLAN : CONTACT);
  const plan = open.find((p) => p.category === d.category);
  const months = Number(d.months ?? 1);
  const total = plan ? money(plan.price! * months, plan.currency) : "";

  useEffect(() => {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  }, [d]);

  // An address ahead of the answers is corrected, or typing the last one would jump ahead.
  useEffect(() => {
    if (asked > step) setParams(step ? { s: String(step) } : {}, { replace: true });
  }, [asked, step, setParams]);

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
    mutationFn: (readyToPay: boolean): Promise<string> =>
      SoloService.send({
        category: d.category!,
        coded: d.coded!,
        hasComputer: d.computer === "yes",
        dayPart: d.part!,
        months,
        readyToPay,
        phone: d.phone ?? "",
        name: d.name ?? "",
      }),
    onSuccess: async (id, payNow) => {
      sessionStorage.removeItem(DRAFT_KEY);
      // Saved: from here the status screen takes over, with the payment sheet open on top.
      await queryClient.invalidateQueries({ queryKey: ["my-solo"] });
      setParams({}, { replace: true });
      window.scrollTo(0, 0);
      const cls = queryClient
        .getQueryData<SoloRequestFull[]>(["my-solo", user?.id])
        ?.find((r) => r.id === id)?.live_classes;
      if (payNow && cls) onPay(cls);
    },
    onError: (e) => setError((e as Error).message),
  });
  function saveContact(e: FormEvent) {
    e.preventDefault();
    if (!nameOk) return setError("Qor magacaaga.");
    if (!phoneOk) return setError("Qor lambarkaaga WhatsApp.");
    go(PLAN);
  }

  const back = () => go(step - 1);
  if (step === CONTACT) {
    return (
      <Sheet
        title="Magacaaga iyo WhatsApp-kaaga?"
        titleRef={title}
        onBack={back}
        category={d.category!}
        details={qs.slice(1).map((x) => [SHORT[x.key], x.options.find((o) => o.value === d[x.key])?.label ?? ""])}
        quiet
      >
        <form onSubmit={saveContact} noValidate>
          <p>Ismail ayaa WhatsApp kugula soo xiriiri doona si aad maalmaha iyo saacadda isula ogolaataan.</p>
          <label>
            Magacaaga oo dhan
            <input
              type="text"
              autoComplete="name"
              maxLength={80}
              value={d.name ?? ""}
              onChange={(e) => {
                setD({ ...d, name: e.target.value });
                setError(null);
              }}
            />
          </label>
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
      </Sheet>
    );
  }

  if (step === PLAN && plan) {
    const from = `/live?s=${PLAN}`;
    return (
      <Sheet
        title="Qorshahaagu waa diyaar"
        titleRef={title}
        onBack={back}
        category={plan.category}
        details={[
          ["Muddada", months > 1 ? `${monthsLabel(months)} × ${money(plan.price!, plan.currency)}` : monthsLabel(months)],
          ["Toddobaadkii", "4 maalmood × 1.5 saac"],
          ["Waqtiga", dayPartLabel(d.part ?? null)],
        ]}
        price={[months > 1 ? "Wadarta" : "Bishii", total]}
      >
        {error && <div className="error-box" role="alert">{error}</div>}
        {user ? (
          <>
            <h2>Diyaar ma u tahay inaad bixiso {total}?</h2>
            <button type="button" className="sq-go" disabled={send.isPending} onClick={() => send.mutate(true)}>
              {send.isPending ? "Sug wax yar…" : `Haa, bixi ${total} hadda`}
            </button>
            <button type="button" className="sq-go sq-go-2" disabled={send.isPending} onClick={() => send.mutate(false)}>
              Wali maya, ila soo hadal
            </button>
            <p className="sq-note">Ismail ayaa kula xaqiijinaya maalmaha iyo saacadda. Haddii la isku waafaqi waayo, lacagta waa laguu soo celinayaa.</p>
          </>
        ) : (
          <>
            <Link to="/signup" state={{ from }} className="sq-go">Samee akoon oo bixi</Link>
            <Link to="/login" state={{ from }} className="sq-back">Akoon ma leedahay? Gal</Link>
          </>
        )}
      </Sheet>
    );
  }

  const q = qs[Math.min(step, qs.length - 1)];
  return (
    <section className="sq sq-ask">
      <div className="sq-bar" role="img" aria-label={`Su'aal ${step + 1} / ${qs.length}`}>
        <i style={{ width: `${((step + 1) / qs.length) * 100}%` }} />
      </div>
      <div className="sq-head">
        {step > 0 && <Back onClick={back} />}
        <h1 ref={title} tabIndex={-1}>{q.title}</h1>
        {step === 0 && (
          <p><img src="/teacher.jpg" alt="" width={34} height={34} />Ismail adiga keliya ayuu ku barayaa.</p>
        )}
      </div>
      <div className={`sq-answers n${q.options.length}`} key={q.key}>
        {q.options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={d[q.key] === o.value}
            onClick={() => answer(q.key, o.value)}
          >
            {o.art}
            <span>
              <b>{o.label}</b>
              {o.sub && <small>{o.sub}</small>}
              {step === 0 && <em aria-hidden>Dooro</em>}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Names of the answers on the card next to the name form. */
const SHORT: Record<Question["key"], string> = {
  category: "Casharka",
  coded: "Hore u samaysay",
  computer: "Computer",
  part: "Waqtiga",
  months: "Muddada",
};

function Back({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="sq-arrow" onClick={onClick} aria-label="Dib u noqo">
      <svg viewBox="0 0 24 24" aria-hidden><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
    </button>
  );
}

/** A title, the chosen subject's card with the details, and what to do next to it. */
function Sheet({ title, titleRef, onBack, category, details, price, quiet, children }: {
  title: string;
  titleRef?: React.Ref<HTMLHeadingElement>;
  onBack?: () => void;
  category?: LiveCategory;
  details?: [string, string][];
  price?: [string, string];
  /** The card only repeats the answers: phones leave it out. */
  quiet?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="sq">
      <div className="sq-head">
        {onBack && <Back onClick={onBack} />}
        <h1 ref={titleRef} tabIndex={-1}>{title}</h1>
      </div>
      <div className="sq-body">
        {category && (
          <div className={`sq-card ${category}${quiet ? " quiet" : ""}`}>
            {category === "mobile" ? AppArt : WebArt}
            <h2>{CATEGORY_LABEL[category]}</h2>
            <dl>
              {details?.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              {price && <div className="big"><dt>{price[0]}</dt><dd>{price[1]}</dd></div>}
            </dl>
          </div>
        )}
        <div className="sq-side">{children}</div>
      </div>
    </section>
  );
}

const STATUS: Record<SoloState, { title: string; text: string }> = {
  new: { title: "Codsigaaga waa la helay", text: "Ismail ayaa WhatsApp kugula soo xiriiri doona. Hadda ayaad bixin kartaa, ama marka waqtiga la xaqiijiyo." },
  approved: { title: "Waa lagu aqbalay!", text: "Maalmaha iyo saacadda waa la xaqiijiyay. Bixi lacagta si aad u bilowdo." },
  paying: { title: "Lacag bixintaadu way socotaa", text: "Ansixi codsiga taleefankaaga. Haddii aad joojisay, 10 daqiiqo kadib mar kale isku day." },
  waiting: { title: "Lacagta waa la helay", text: "Ismail ayaa WhatsApp kugula soo xiriiri doona si aad maalmaha iyo saacadda isula ogolaataan." },
  paid: { title: "Waa lagu aqbalay!", text: "Fasalkaagu waa diyaar. Linkiga Google Meet halkan ayuu kaaga soo muuqan doonaa ka hor fasalka." },
  declined: { title: "Codsigaaga lama aqbalin", text: "Waan ka xumahay, hadda kuma qaadan karo." },
};

/** Where the student stands: sent, paid, accepted. */
function Progress({ state }: { state: SoloState }) {
  const paid = state === "waiting" || state === "paid";
  const accepted = state === "approved" || state === "paid";
  return (
    <ul className="sq-steps">
      {([["Codsiga", true], ["Lacagta", paid], ["Waqtiga", accepted]] as const).map(([label, done]) => (
        <li key={label} className={done ? "on" : ""}>
          <i aria-hidden>{done ? "✓" : ""}</i>
          {label}
          <span className="sr-only">{done ? " waa dhammaaday" : " waa la sugayaa"}</span>
        </li>
      ))}
    </ul>
  );
}

function SoloStatus({
  request: r,
  state,
  meetLink,
  onPay,
  onAgain,
}: {
  request: SoloRequestFull;
  state: SoloState;
  meetLink: string | null;
  onPay: (cls: LiveClass) => void;
  /** Missing when no subject is open. */
  onAgain?: () => void;
}) {
  const queryClient = useQueryClient();
  const cls = r.live_classes;
  const cancel = useMutation({
    mutationFn: () => SoloService.close(r.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["my-solo"] }),
  });
  const price = money(r.price, r.currency);

  if (state === "declined") {
    return (
      <Sheet title={STATUS.declined.title}>
        <p>{STATUS.declined.text}</p>
        {r.decline_reason && <blockquote className="sq-reason">{r.decline_reason}</blockquote>}
        {r.refund && (
          <p className="sq-refund">
            <b>{price}</b>{" "}
            {r.refund === "done" ? "waa laguu soo celiyay." : "waa laguu soo celinayaa. Ismail ayaa WhatsApp kugula soo xiriiri doona."}
          </p>
        )}
        {onAgain && <button type="button" className="sq-go" onClick={onAgain}>Codsi cusub dir</button>}
      </Sheet>
    );
  }

  return (
    <Sheet
      title={STATUS[state].title}
      category={r.category}
      details={[
        ...(r.class_days && r.start_time
          ? [["Maalmaha", formatDays(r.class_days)], ["Saacadda", `${formatTime(r.start_time)} (Soomaaliya)`]] as [string, string][]
          : [["Waqtiga", dayPartLabel(r.day_part)]] as [string, string][]),
        ...(cls?.start_date ? [["Bilow", shortDate(cls.start_date)]] as [string, string][] : []),
        ["Muddada", monthsLabel(r.months)],
      ]}
      price={[r.months > 1 ? "Wadarta" : "Bishii", price]}
    >
      <Progress state={state} />
      {!meetLink && <p>{STATUS[state].text}</p>}
      {(state === "approved" || state === "new") && cls && (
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
  const text = {
    new: "Codsi la sugayo",
    approved: "Waa lagu aqbalay, lacagta bixi",
    paying: "Lacag sugaya",
    waiting: "Lacagta waa la helay, waqtiga ayaa la sugayaa",
    paid: "Waa diyaar",
    declined: "Lama aqbalin",
  }[state];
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
