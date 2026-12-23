import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LiveService } from "../../services/live.service";
import { SoloService, type SoloRequestFull } from "../../services/solo.service";
import { CATEGORY_LABEL, DAY_NAMES, WEEK_ORDER, formatDate, formatDays, formatTime, whatsappChatUrl } from "../../lib/live";
import { DAY_PARTS, SOLO_DAYS, SOLO_TIMES, soloFinished } from "../../lib/solo";
import { formatPrice } from "../CourseCard";
import Spinner from "../Spinner";
import ErrorMessage from "../ErrorMessage";
import type { LiveRegistration, SoloPlan } from "../../types/db";
import "../../solo.css";

const money = (n: number, currency: string) => formatPrice(n, currency).replace(".00", "");
const SITE = "https://www.ismailbulbul.online/live";

type Tab = "todo" | "unpaid" | "students" | "history";

/** A request with what the payments say about it. */
interface Item {
  r: SoloRequestFull;
  /** The payment, also after a rejection (then the seat is cancelled). */
  payment: LiveRegistration | undefined;
  paid: boolean;
  tab: Tab;
}

function toItem(r: SoloRequestFull, regs: LiveRegistration[]): Item {
  const seat = regs.find((g) => g.class_id === r.class_id);
  const paid = seat?.status === "paid";
  const payment = paid || (r.refund && seat?.payment_reference) ? seat : undefined;
  let tab: Tab = "history";
  if (r.status === "new" || r.refund === "due" || (paid && r.status !== "approved")) tab = "todo";
  else if (r.status === "approved" && !paid) tab = "unpaid";
  else if (r.status === "approved" && !soloFinished(r.live_classes)) tab = "students";
  return { r, payment, paid, tab };
}

/** Somali message ready to send, for where the request stands. */
function message({ r, paid }: Item): string {
  const hi = `Salaan ${r.name}, waa Ismail (BulbulCourses).`;
  const price = money(r.price, r.currency);
  const lesson = CATEGORY_LABEL[r.category];
  if (r.refund === "done") return `${hi} Lacagtaadii ${price} waan kuu soo celiyay.`;
  if (r.status === "declined") {
    return [
      `${hi} Waan ka xumahay, codsigaaga ${lesson} hadda ma aqbali karo.`,
      r.decline_reason,
      r.refund === "due" ? `Lacagtaada ${price} waan kuu soo celinayaa.` : "",
    ].filter(Boolean).join(" ");
  }
  if (r.status === "approved" && r.class_days && r.start_time) {
    const start = r.live_classes?.start_date ? ` Waxaan bilaabaynaa ${formatDate(r.live_classes.start_date)}.` : "";
    const end = paid ? ` Fasalka halkan ka gal: ${SITE}` : ` Fadlan halkan ka bixi ${price}: ${SITE}`;
    return `${hi} Waa lagu aqbalay ${lesson}! ${formatDays(r.class_days)}, ${formatTime(r.start_time)} (Soomaaliya).${start}${end}`;
  }
  return `${hi} Waan helay codsigaaga ${lesson}. Maalmahee iyo saacaddee ayaa kuu fiican?`;
}
const chatUrl = (item: Item) => `${whatsappChatUrl(item.r.phone)}?text=${encodeURIComponent(message(item))}`;

const EMPTY: Record<Tab, string> = {
  todo: "Nothing to do. New requests appear here.",
  unpaid: "No approved student is waiting to pay.",
  students: "No students yet.",
  history: "Nothing here yet.",
};

/** Admin > Macallin Gaar ah: the students' requests and the 1-on-1 prices. */
export default function SoloAdmin() {
  const plans = useQuery({ queryKey: ["solo-plans"], queryFn: () => SoloService.plans() });
  const requests = useQuery({ queryKey: ["admin-solo"], queryFn: () => SoloService.requests(), refetchInterval: 60_000 });
  const regs = useQuery({ queryKey: ["admin-live-registrations"], queryFn: () => LiveService.registrations(), refetchInterval: 60_000 });
  const [tab, setTab] = useState<Tab>("todo");
  // The card just answered moves to another tab, so its next step is offered on top.
  const [answered, setAnswered] = useState<string | null>(null);

  const failed = [plans, requests, regs].find((q) => q.isError && !q.data);
  if (failed) return <ErrorMessage error={failed.error} onRetry={() => failed.refetch()} />;
  if (!plans.data || !requests.data || !regs.data) return <Spinner label="Loading 1-on-1…" />;

  const items = requests.data.map((r) => toItem(r, regs.data));
  const inTab = (t: Tab) => items.filter((i) => i.tab === t);
  // Paid students first, then the one waiting longest.
  const rows = tab === "todo" ? inTab(tab).reverse().sort((a, b) => Number(b.paid) - Number(a.paid)) : inTab(tab);
  const students = inTab("students").length;
  const done = items.find((i) => i.r.id === answered);

  const tabs: [Tab, string][] = [
    ["todo", "To do"],
    ["unpaid", "Unpaid"],
    ["students", "Students"],
    ["history", "History"],
  ];

  return (
    <section className="soa">
      <div className="soa-tabs" role="tablist" aria-label="Requests">
        {tabs.map(([t, label]) => {
          const n = inTab(t).length;
          return (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {label}
              {n > 0 && <span className={t === "todo" ? "hot" : ""}>{n}</span>}
            </button>
          );
        })}
      </div>

      {done && done.r.status !== "new" && (
        <div className="soa-done" role="status">
          <span>
            <b>{done.r.name}</b> {done.r.status === "approved" ? "is approved." : "is rejected."} Now tell them.
          </span>
          <a className="btn btn-sm lva-wa" href={chatUrl(done)} target="_blank" rel="noreferrer">Send on WhatsApp</a>
          <button type="button" className="soa-x" aria-label="Close" onClick={() => setAnswered(null)}>×</button>
        </div>
      )}

      {tab === "students" && students > 0 && (
        <p className="muted soa-load">{students} student{students > 1 ? "s" : ""}, {students * 6} teaching hours a week.</p>
      )}

      {rows.length === 0 ? (
        <p className="soa-empty">{EMPTY[tab]}</p>
      ) : (
        <div className="soa-list">
          {rows.map((i) => (
            <RequestCard key={i.r.id} item={i} onAnswered={() => setAnswered(i.r.id)} />
          ))}
        </div>
      )}

      <h2>Prices</h2>
      <PlanBar plans={plans.data} />
    </section>
  );
}

function PlanBar({ plans }: { plans: SoloPlan[] }) {
  return (
    <div className="soa-plans">
      {plans.map((p) => (
        <PlanRow key={p.category} plan={p} />
      ))}
    </div>
  );
}

function PlanRow({ plan }: { plan: SoloPlan }) {
  const queryClient = useQueryClient();
  const [price, setPrice] = useState(plan.price?.toString() ?? "");
  const value = Number(price);
  const valid = price.trim() !== "" && Number.isFinite(value) && value > 0;
  const changed = valid && value !== plan.price;
  const save = useMutation({
    mutationFn: (is_open: boolean) => SoloService.savePlan(plan.category, { price: valid ? value : plan.price, is_open }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["solo-plans"] }),
  });

  return (
    <form
      className="soa-plan"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed) save.mutate(plan.is_open);
      }}
    >
      <b>{CATEGORY_LABEL[plan.category]}</b>
      <label className="soa-price">
        $
        <input
          type="number"
          min="0.01"
          step="0.01"
          aria-label={`${CATEGORY_LABEL[plan.category]}: price per month in dollars`}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
        a month
      </label>
      {changed && <button type="submit" className="btn btn-primary btn-sm" disabled={save.isPending}>Save</button>}
      <button
        type="button"
        role="switch"
        aria-checked={plan.is_open}
        aria-label={`${CATEGORY_LABEL[plan.category]}: students can send requests`}
        className="soa-switch"
        disabled={(!plan.is_open && !valid) || save.isPending}
        onClick={() => save.mutate(!plan.is_open)}
      >
        <i />
        {plan.is_open ? "Open" : "Closed"}
      </button>
      {save.error && <div className="error-box">{(save.error as Error).message}</div>}
    </form>
  );
}

function statusOf({ r, paid, tab }: Item): [label: string, tone: "good" | "warn" | "bad" | "mute"] {
  if (r.refund === "due") return ["Send the money back", "bad"];
  if (r.refund === "done") return ["Rejected, money sent back", "mute"];
  if (tab === "todo") return paid ? ["Paid, choose the time", "good"] : ["New, not paid", "warn"];
  if (tab === "unpaid") return ["Approved, not paid", "warn"];
  if (tab === "students") return ["Paid", "good"];
  if (r.status === "approved") return ["Finished", "mute"];
  return [r.status === "declined" ? "Rejected" : "Cancelled by student", "mute"];
}

function RequestCard({ item, onAnswered }: { item: Item; onAnswered: () => void }) {
  const { r, payment, paid, tab } = item;
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-solo"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-live-registrations"] }),
    ]);
  const [form, setForm] = useState<"approve" | "reject" | null>(null);
  const refunded = useMutation({ mutationFn: () => SoloService.markRefunded(r.id), onSuccess: refresh });
  const [label, tone] = statusOf(item);
  const price = money(r.price, r.currency);
  const answer = tab === "todo" && r.refund !== "due";
  const finish = async () => {
    onAnswered();
    await refresh();
  };

  return (
    <article className="card soa-card">
      <header>
        <span className="soa-avatar" aria-hidden>{r.name.trim().charAt(0).toUpperCase()}</span>
        <div>
          <h3>{r.name}</h3>
          <p>{CATEGORY_LABEL[r.category]} · {r.months} month{r.months > 1 ? "s" : ""} · asked {formatDate(r.created_at.slice(0, 10))}</p>
        </div>
        <span className={`soa-tag ${tone}`}>{label}</span>
      </header>

      <dl>
        <div><dt>Total</dt><dd>{price}</dd></div>
        {r.class_days && r.start_time ? (
          <>
            <div><dt>Days</dt><dd>{formatDays(r.class_days)}</dd></div>
            <div><dt>Time</dt><dd>{formatTime(r.start_time)}</dd></div>
            {r.live_classes?.start_date && <div><dt>Starts</dt><dd>{formatDate(r.live_classes.start_date)}</dd></div>}
          </>
        ) : (
          r.day_part && <div><dt>Wants</dt><dd>{{ morning: "Morning", afternoon: "Afternoon", evening: "Evening" }[r.day_part]}</dd></div>
        )}
        {r.has_computer !== null && <div><dt>Computer</dt><dd>{r.has_computer ? "Yes" : "No"}</dd></div>}
        {r.coded && <div><dt>Built before</dt><dd>{{ no: "Never", some: "A little", yes: "Yes" }[r.coded]}</dd></div>}
        {!payment && r.ready_to_pay !== null && tab !== "history" && (
          <div><dt>Ready to pay</dt><dd>{r.ready_to_pay ? "Yes" : "Not yet"}</dd></div>
        )}
      </dl>
      {payment && (
        <p className="soa-pay">
          {money(payment.amount ?? r.price, payment.currency ?? r.currency)} paid with {payment.payment_channel ?? "—"}
          {payment.phone && ` from +${payment.phone}`} · reference {payment.payment_reference ?? "—"}
        </p>
      )}
      {r.status === "declined" && r.decline_reason && <p className="soa-pay">Reason: {r.decline_reason}</p>}

      {form === "approve" && <ApproveForm r={r} paid={paid} onDone={finish} onBack={() => setForm(null)} />}
      {form === "reject" && <RejectForm r={r} paid={paid} onDone={finish} onBack={() => setForm(null)} />}

      {!form && (
        <div className="soa-actions">
          {answer && <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm("approve")}>Approve</button>}
          {r.refund === "due" && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={refunded.isPending}
              onClick={() => window.confirm(`Did you already send ${price} back to ${r.name}? The student will see that it was sent.`) && refunded.mutate()}
            >
              I sent {price} back
            </button>
          )}
          <a className="btn btn-sm lva-wa" href={chatUrl(item)} target="_blank" rel="noreferrer">WhatsApp</a>
          {(answer || tab === "unpaid" || tab === "students") && (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setForm("reject")}>
              {tab === "students" ? "Stop and refund" : "Reject"}
            </button>
          )}
        </div>
      )}
      {refunded.error && <div className="error-box">{(refunded.error as Error).message}</div>}
      {(tab === "unpaid" || tab === "students") && r.class_id && <MeetLink classId={r.class_id} />}
    </article>
  );
}

interface FormProps {
  r: SoloRequestFull;
  paid: boolean;
  onDone: () => Promise<void>;
  onBack: () => void;
}

function ApproveForm({ r, paid, onDone, onBack }: FormProps) {
  const [days, setDays] = useState<number[]>([]);
  const [time, setTime] = useState(DAY_PARTS.find((p) => p.value === r.day_part)?.first ?? "08:00");
  const [startDate, setStartDate] = useState("");
  const [meet, setMeet] = useState("");
  const approve = useMutation({
    mutationFn: () => SoloService.approve(r.id, { days, time, startDate, meetLink: meet }),
    onSuccess: onDone,
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    approve.mutate();
  }

  return (
    <form className="soa-form" onSubmit={submit}>
      <fieldset className="lva-days">
        <legend>Choose {SOLO_DAYS} days ({days.length}/{SOLO_DAYS})</legend>
        {WEEK_ORDER.map((d) => (
          <label key={d} className={`lva-day ${days.includes(d) ? "lva-day-on" : ""}`}>
            <input
              type="checkbox"
              checked={days.includes(d)}
              disabled={!days.includes(d) && days.length === SOLO_DAYS}
              onChange={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}
            />
            {DAY_NAMES[d]}
          </label>
        ))}
      </fieldset>
      <div className="soa-fields">
        <label>
          Time (Somalia)
          <select value={time} onChange={(e) => setTime(e.target.value)}>
            {SOLO_TIMES.map((t) => (
              <option key={t} value={t}>{formatTime(t)}</option>
            ))}
          </select>
        </label>
        <label>
          First lesson
          <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </label>
        <label>
          Google Meet link (optional now)
          <input type="url" maxLength={300} placeholder="https://meet.google.com/…" value={meet} onChange={(e) => setMeet(e.target.value)} />
        </label>
      </div>
      {approve.error && <div className="error-box">{(approve.error as Error).message}</div>}
      <div className="soa-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={days.length !== SOLO_DAYS || !startDate || approve.isPending}>
          {approve.isPending ? "Saving…" : paid ? "Approve" : "Approve, then they pay"}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>Back</button>
      </div>
    </form>
  );
}

const REASONS = ["Waqtigan arday kale ayaa haysta.", "Hadda kuraasta way buuxaan.", "Marka hore computer ayaad u baahan tahay."];

function RejectForm({ r, paid, onDone, onBack }: FormProps) {
  const [reason, setReason] = useState("");
  const reject = useMutation({ mutationFn: () => SoloService.decline(r.id, reason), onSuccess: onDone });
  const price = money(r.price, r.currency);
  return (
    <form
      className="soa-form"
      onSubmit={(e) => {
        e.preventDefault();
        reject.mutate();
      }}
    >
      <label>
        Why? The student sees this (optional)
        <textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="soa-reasons">
        {REASONS.map((x) => (
          <button key={x} type="button" aria-pressed={reason === x} onClick={() => setReason(x)}>{x}</button>
        ))}
      </div>
      {paid && (
        <p className="soa-warn">
          {r.name} already paid {price}. The site cannot send it back: you send it yourself, then press "I sent {price} back".
        </p>
      )}
      {reject.error && <div className="error-box">{(reject.error as Error).message}</div>}
      <div className="soa-actions">
        <button type="submit" className="btn btn-sm soa-reject" disabled={reject.isPending}>
          {reject.isPending ? "Saving…" : paid ? `Reject, I will refund ${price}` : "Reject"}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>Back</button>
      </div>
    </form>
  );
}

/** The student sees the link only after paying. */
function MeetLink({ classId }: { classId: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["live-meet", classId], queryFn: () => LiveService.meetLink(classId) });
  const [draft, setDraft] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => LiveService.setMeetLink(classId, draft ?? ""),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["live-meet", classId] });
      setDraft(null);
    },
  });
  const missing = query.data === "" && draft === null;
  return (
    <div className="soa-meet">
      <label>
        Google Meet link {missing && <em>missing</em>}
        <input
          type="url"
          maxLength={300}
          placeholder="https://meet.google.com/…"
          value={draft ?? query.data ?? ""}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      {draft !== null && (
        <button type="button" className="btn btn-primary btn-sm" disabled={save.isPending} onClick={() => save.mutate()}>Save</button>
      )}
      {(query.error ?? save.error) && <div className="error-box">{((query.error ?? save.error) as Error).message}</div>}
    </div>
  );
}
