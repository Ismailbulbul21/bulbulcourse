import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { PaymentService } from "../services/payment.service";
import { LiveService, type MyLiveClass, type RegistrationInput } from "../services/live.service";
import { useAuthStore } from "../stores/authStore";
import { formatPrice } from "../components/CourseCard";
import "../live.css";
import "../live-form.css";
import LiveRegisterForm from "../components/LiveRegisterForm";
import SoloClass, { MySoloRow, useSoloPlans } from "../components/SoloClass";
import Spinner from "../components/Spinner";
import ErrorMessage from "../components/ErrorMessage";
import {
  CATEGORY_LABEL,
  DAY_SHORT,
  WEEK_ORDER,
  dateParts,
  dayRange,
  formatTime,  learnPoints,
  shortDate,
  shortDuration,
  daysUntil,
} from "../lib/live";
import type { LiveClass, PaymentChannel } from "../types/db";

/** Published classes and the seats taken in each. */
function useLiveData() {
  const classesQuery = useQuery({
    queryKey: ["live-classes"],
    queryFn: () => LiveService.listPublished(),
  });
  const seatsQuery = useQuery({
    queryKey: ["live-seats"],
    queryFn: () => LiveService.seatsTaken(),
  });
  return { classesQuery, taken: (id: string) => seatsQuery.data?.[id] ?? 0 };
}

function TeacherBox() {
  return (
    <section className="lv-teacher">
      <img src="/teacher.jpg" alt="Ismail Bulbul" width={88} height={88} />
      <div>
        <span className="lv-teacher-label">Macallinkaaga</span>
        <h3>Ismail Bulbul</h3>
        <p>Wuxuu dhisay apps ku jira Google Play, wuxuuna ku baraa sida AI loogu dhiso.</p>
      </div>
    </section>
  );
}

/**
 * "Macallin Gaar ah": 1-on-1 lessons first, then any published group class,
 * shown in full (tabs pick the class when there are several). Students log in, then
 * pay for a seat (pay-live-class edge function) or sign up free for a free
 * class or the waiting list. Phone numbers are readable only by the admin.
 * ?class=<id> picks a class; ?register=1 (back from log-in) opens the sheet.
 */
export default function Live() {
  const { classesQuery, taken } = useLiveData();
  const plansQuery = useSoloPlans();
  const [paying, setPaying] = useState<LiveClass | null>(null);
  const mineQuery = useMyLiveClasses();
  const [params, setParams] = useSearchParams();
  const [linkedId] = useState(params.get("class"));
  const [selectedId, setSelectedId] = useState<string | null>(linkedId);
  const devForm = import.meta.env.DEV ? Number(params.get("f") ?? 0) || 0 : 0;
  const [registering, setRegistering] = useState(params.get("register") === "1" || devForm > 0);
  useEffect(() => {
    if (params.get("register")) setParams({}, { replace: true });
  }, [params, setParams]);

  const classes = classesQuery.data ?? [];
  const cls = classes.find((c) => c.id === selectedId) ?? classes[0];
  // A link to one group class shows that class without the 1-on-1 questions above it.
  const linked = Boolean(linkedId) && (classesQuery.isPending || classes.some((c) => c.id === linkedId));
  const mine = cls ? mineQuery.data?.find((m) => m.class_id === cls.id) : undefined;

  return (
    <div className="rd lv">
      {linked && classesQuery.isPending ? (
        <Spinner label="Fasalka ayaa la soo saarayaa…" />
      ) : linked ? null : plansQuery.isPending ? (
        <Spinner label="Fasallada ayaa la soo saarayaa…" />
      ) : plansQuery.isError ? (
        <ErrorMessage error={plansQuery.error} onRetry={() => plansQuery.refetch()} />
      ) : (
        <SoloClass plans={plansQuery.data} onPay={setPaying} />
      )}

      {classesQuery.isError ? (
        <ErrorMessage error={classesQuery.error} onRetry={() => classesQuery.refetch()} />
      ) : cls && (
        <>
          {classes.length > 1 && (
            <div className="lv-tabs" role="tablist" aria-label="Fasallada">
              {classes.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={c.id === cls.id}
                  className={c.id === cls.id ? "on" : ""}
                  onClick={() => setSelectedId(c.id)}
                >
                  {CATEGORY_LABEL[c.category]}
                </button>
              ))}
            </div>
          )}
          <LiveClassDetail
            cls={cls}
            taken={taken(cls.id)}
            mine={mine}
            onRegister={() => setRegistering(true)}
          />
          <TeacherBox />
        </>
      )}

      {paying && <RegistrationSheet cls={paying} full={false} onClose={() => setPaying(null)} />}
      {registering && cls && (
        <RegistrationSheet
          cls={cls}
          full={taken(cls.id) >= cls.seats}
          onClose={() => setRegistering(false)}
          devPreview={devForm > 0}
        />
      )}
    </div>
  );
}

/** Old /live/:classId links now open the class on the Toos page. */
export function LiveClassRedirect() {
  const { classId } = useParams<{ classId: string }>();
  return <Navigate to={`/live?class=${classId ?? ""}`} replace />;
}

// ── Icons (line style, inherit the text color) ─────────────────────
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}
const CalendarIcon = () => (
  <Icon>
    <rect x="3.5" y="5" width="17" height="15" rx="3" />
    <path d="M8 3v4M16 3v4M3.5 10h17" />
  </Icon>
);
const ClockIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Icon>
);
const TimerIcon = () => (
  <Icon>
    <circle cx="12" cy="13" r="7.5" />
    <path d="M12 9.5V13M9.5 2.5h5" />
  </Icon>
);
const WeeksIcon = () => (
  <Icon>
    <path d="M4 6h16M4 12h16M4 18h10" />
  </Icon>
);
const VideoIcon = () => (
  <Icon>
    <rect x="3" y="6.5" width="12.5" height="11" rx="2.5" />
    <path d="m15.5 10.5 5-3v9l-5-3" />
  </Icon>
);
const ChatIcon = () => (
  <Icon>
    <path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z" />
  </Icon>
);
const CheckIcon = () => (
  <Icon>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

function LiveClassDetail({
  cls,
  taken,
  mine,
  onRegister,
}: {
  cls: LiveClass;
  taken: number;
  mine: MyLiveClass | undefined;
  onRegister: () => void;
}) {
  const seatsLeft = Math.max(0, cls.seats - taken);
  const full = seatsLeft === 0;
  const filled = Math.min(100, Math.round((Math.min(taken, cls.seats) / cls.seats) * 100));
  const points = learnPoints(cls.description);
  const date = cls.start_date ? dateParts(cls.start_date) : null;
  const when = whenLine(cls);
  const hasPrice = (cls.price ?? 0) > 0;
  const price = hasPrice ? formatPrice(cls.price!, cls.currency) : "Bilaash";
  const label = full
    ? "Ku biir liiska sugitaanka"
    : hasPrice
      ? `Is diiwaangeli · ${price}`
      : "Is diiwaangeli bilaash";

  // On phones a bar with the button sticks to the bottom once the big button scrolls away.
  const actionRef = useRef<HTMLDivElement>(null);
  const [actionVisible, setActionVisible] = useState(true);
  useEffect(() => {
    const el = actionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setActionVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const button = cls.registration_open ? (
    <button type="button" className={`lv-go ${full ? "lv-go-wait" : ""}`} onClick={onRegister}>
      {label}
      <span aria-hidden>→</span>
    </button>
  ) : (
    <span className="lv-closed">Diiwaangelinta waa xiran tahay</span>
  );

  return (
    <article className={`lv-card lv-${cls.category}`}>
      <div className="lv-top">
        <div className="lv-date" aria-label={cls.start_date ? `Bilow: ${shortDate(cls.start_date)}` : "Taariikhda dhawaan"}>
          {date ? (
            <>
              <span className="lv-date-month">{date.month}</span>
              <span className="lv-date-day">{date.day}</span>
              <span className="lv-date-year">{date.year}</span>
            </>
          ) : (
            <>
              <span className="lv-date-month">Bilow</span>
              <span className="lv-date-day lv-date-tbd">?</span>
              <span className="lv-date-year">Dhawaan</span>
            </>
          )}
        </div>
        <div className="lv-title">
          <div className="lv-tags">
            <span className="lv-live">● Fasal toos ah</span>
            <span className="lv-tag">{CATEGORY_LABEL[cls.category]}</span>
          </div>
          <h1>{cls.title.replace(/\s+/g, " ")}</h1>
          {when && <p className="lv-when">{when}</p>}
        </div>
      </div>

      <div className="lv-action" ref={actionRef}>
        {mine ? (
          <div className="lv-mine-bar">
            <MineBox mine={mine} />
          </div>
        ) : (
          button
        )}
        <div className="lv-seats">
          <div className="lv-seats-text">
            <b>{full ? "Kuraasta way buuxsantay" : `${seatsLeft} kursi ayaa haray`}</b>
            <span>
              {Math.min(taken, cls.seats)}/{cls.seats}
            </span>
          </div>
          <div className="lv-bar" aria-hidden>
            <i style={{ width: `${filled}%` }} />
          </div>
        </div>
      </div>

      {cls.class_days.length > 0 && (
        <div className="lv-week" aria-label="Maalmaha fasalka">
          {WEEK_ORDER.map((d) => (
            <span key={d} className={cls.class_days.includes(d) ? "lv-day-on" : ""}>
              {DAY_SHORT[d]}
            </span>
          ))}
        </div>
      )}

      <div className="lv-tiles">
        <div className="lv-tile">
          <CalendarIcon />
          <span>Bilow</span>
          <b>{cls.start_date ? shortDate(cls.start_date) : "Dhawaan"}</b>
        </div>
        <div className="lv-tile">
          <ClockIcon />
          <span>Saacadda</span>
          <b>{cls.start_time ? formatTime(cls.start_time) : "Dhawaan"}</b>
          {cls.start_time && <small>Waqtiga Soomaaliya</small>}
        </div>
        <div className="lv-tile">
          <TimerIcon />
          <span>Fasal kasta</span>
          <b>{shortDuration(cls.duration_minutes)}</b>
        </div>
        <div className="lv-tile">
          <WeeksIcon />
          <span>Muddada</span>
          <b>{cls.weeks ? `${cls.weeks} toddobaad` : "Dhawaan"}</b>
        </div>
      </div>

      {points.length > 0 && (
        <div className="lv-learn">
          <h3>Waxaad baran doontaa</h3>
          <ul>
            {points.map((p, i) => (
              <li key={i}>
                <CheckIcon />
                {p}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="lv-meta">
        <span>
          <VideoIcon /> Google Meet, si toos ah
        </span>
        <span>
          <ChatIcon />{" "}
          {hasPrice ? `Qiimaha: ${price}` : "Bilaash"}
        </span>
      </div>

      {!mine && cls.registration_open && (
        <div className={`lv-sticky ${actionVisible ? "" : "lv-sticky-on"}`} aria-hidden={actionVisible}>
          <div>
            <b>{price}</b>
            <span>{full ? "Liiska sugitaanka" : `${seatsLeft} kursi ayaa haray`}</span>
          </div>
          {button}
        </div>
      )}
    </article>
  );
}

function RegistrationSheet({
  cls,
  full: fullAtOpen,
  onClose,
  devPreview = false,
}: {
  cls: LiveClass;
  full: boolean;
  onClose: () => void;
  /** Local preview only: show the form without logging in. */
  devPreview?: boolean;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const mineQuery = useMyLiveClasses();
  const mine = mineQuery.data?.find((m) => m.class_id === cls.id);
  const [full, setFull] = useState(fullAtOpen);
  const paid = (cls.price ?? 0) > 0 && !full;
  const [channel, setChannel] = useState<PaymentChannel>("EVC");
  // One number: the one they pay from, also kept as their contact number.
  const [number, setNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<"registered" | "waitlist" | "paid" | null>(null);

  // Close on Escape and stop the page behind from scrolling.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const submit = useMutation({
    mutationFn: async (): Promise<"registered" | "waitlist" | "paid" | "full"> => {
      const input: RegistrationInput = { phone: number, level: null, preferred_time: "any" };
      if (!paid) return LiveService.register(cls.id, input);
      const r = await LiveService.pay(cls.id, channel === "CARD" ? { ...input, phone: "" } : input, channel, channel === "CARD" ? "" : number);
      if (r.status === "redirect") {
        // Card: Sifalo's secure page; it sends the student back to /pay/return.
        window.location.assign(r.checkout_url);
        return new Promise<never>(() => {});
      }
      if (r.status === "pending") {
        // eDahab PIN not answered yet: keep asking the server.
        const s = await PaymentService.waitForSifalo(r.order_id);
        if (s.status === "paid") return "paid";
        throw new Error(
          s.status === "failed"
            ? s.message ?? "Lacag bixintu way fashilantay. Fadlan mar kale isku day."
            : "Wali lama xaqiijin lacag bixinta. Haddii lacag lagaa jaray, kursigaagu si toos ah ayuu u xaqiijmi doonaa — eeg Dashboard-ka."
        );
      }
      return r.status;
    },
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["live-seats"] });
      void queryClient.invalidateQueries({ queryKey: ["my-live"] });
      if (r === "full") {
        setFull(true);
        setError("Kuraasta hadda way buuxsantay. Waxaad ku biiri kartaa liiska sugitaanka, bilaash.");
      } else {
        setResult(r);
      }
    },
    onError: (e) => setError((e as Error).message),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cardPay = paid && channel === "CARD";
    if (!cardPay && number.replace(/[^0-9]/g, "").length < 7)
      return setError(paid ? "Fadlan qor lambarka lacagta ka bixi doonta." : "Fadlan qor lambarkaaga.");
    submit.mutate();
  }

  const back = `/live?class=${cls.id}&register=1`;
  const price = cls.price != null ? formatPrice(cls.price, cls.currency) : null;

  let body: ReactNode;
  if (!user && !devPreview) {
    body = (
      <div className="lv-done">
        <span className="lv-done-icon">👤</span>
        <b>Marka hore gal akoonkaaga</b>
        <p>Akoon ayaad u baahan tahay si aad kursi u qabsato, kadibna fasalka iyo linkiga Google Meet waxaad ka heli doontaa halkan.</p>
        <Link to="/signup" state={{ from: back }} className="lv-cta" onClick={onClose}>
          Samee akoon
        </Link>
        <Link to="/login" state={{ from: back }} className="lv-login-link" onClick={onClose}>
          Akoon ma leedahay? Gal
        </Link>
      </div>
    );
  } else if (!result && mine && !devPreview) {
    body = <MineBox mine={mine} onClose={onClose} />;
  } else if (!result && mineQuery.isPending && !devPreview) {
    body = <Spinner label="Sugaya…" />;
  } else if (result) {
    body = (
      <div className="lv-done">
        {result === "waitlist" ? (
          <>
            <span className="lv-done-icon lv-done-wait">⏳</span>
            <b>Waxaad ku jirtaa liiska sugitaanka</b>
            <p>Haddii kursi banaanaado ama fasal cusub furmo, WhatsApp ayaan kugula soo xiriiri doonaa.</p>
          </>
        ) : (
          <>
            <span className="lv-done-icon">✓</span>
            <b>{result === "paid" ? "Lacagta waa la helay, kursigaagu waa diyaar!" : "Waad is diiwaangelisay!"}</b>
            <p>
              Linkiga Google Meet wuxuu kaaga soo muuqan doonaa bogga fasalka iyo Dashboard-kaaga.
              WhatsApp ayaan sidoo kale kugula soo xiriiri doonaa.
            </p>
          </>
        )}
        <button type="button" className="lv-cta" onClick={onClose}>
          Xir
        </button>
      </div>
    );
  } else {
    body = (
      <LiveRegisterForm
        title={cls.title.replace(/\s+/g, " ")}
        dateLine={dateLine(cls)}
        price={(price ?? "").replace(".00", "")}
        paid={paid}
        full={full}
        channel={channel}
        setChannel={setChannel}
        number={number}
        setNumber={(n) => {
          setNumber(n);
          setError(null);
        }}
        error={error}
        pending={submit.isPending}
        onSubmit={handleSubmit}
      />
    );
  }

  return (
    <div className="lv-overlay" onMouseDown={(e) => e.target === e.currentTarget && !submit.isPending && onClose()}>
      <div
        className={`lv-sheet rf-sheet lv-${cls.category}`}
        role="dialog"
        aria-modal="true"
        aria-label={cls.title.replace(/\s+/g, " ")}
      >
        <button type="button" className="lv-sheet-close" onClick={onClose} aria-label="Xir" disabled={submit.isPending}>
          ×
        </button>
        {body}
      </div>
    </div>
  );
}

/** The student already has a place: show it, with the Meet link once there is one. */
function MineBox({ mine, onClose }: { mine: MyLiveClass; onClose?: () => void }) {
  return (
    <div className="lv-done lv-mine">
      {mine.on_waitlist ? (
        <>
          <span className="lv-done-icon lv-done-wait">⏳</span>
          <b>Waxaad ku jirtaa liiska sugitaanka</b>
          <p>Haddii kursi banaanaado, WhatsApp ayaan kugula soo xiriiri doonaa.</p>
        </>
      ) : mine.status === "pending" ? (
        <>
          <span className="lv-done-icon lv-done-wait">📱</span>
          <b>Lacag bixintaadu way socotaa</b>
          <p>Ansixi codsiga taleefankaaga. Haddii aad joojisay, 10 daqiiqo kadib mar kale isku day.</p>
        </>
      ) : (
        <>
          <span className="lv-done-icon">✓</span>
          <b>Kursigaagu waa diyaar</b>
          {mine.meet_link ? (
            <a className="lv-cta lv-meet" href={mine.meet_link} target="_blank" rel="noreferrer">
              Gal fasalka (Google Meet)
            </a>
          ) : (
            <p>Linkiga Google Meet halkan ayuu kaaga soo muuqan doonaa ka hor fasalka.</p>
          )}
        </>
      )}
      {onClose && (
        <button type="button" className="lv-login-link" onClick={onClose}>
          Xir
        </button>
      )}
    </div>
  );
}

/** The logged-in student's classes (empty when logged out). */
export function useMyLiveClasses() {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: ["my-live", user?.id],
    queryFn: () => LiveService.myClasses(),
    enabled: Boolean(user),
  });
}

/** Dashboard section: the student's live classes, with the Meet link once there is one. */
export function MyLiveSection() {
  const mineQuery = useMyLiveClasses();
  const { classesQuery } = useLiveData();
  const rows = (mineQuery.data ?? [])
    .map((m) => ({ m, cls: classesQuery.data?.find((c) => c.id === m.class_id) }))
    .filter((r): r is { m: MyLiveClass; cls: LiveClass } => Boolean(r.cls));
  if (rows.length === 0) return <MySoloRow />;

  return (
    <>
    <MySoloRow />
    <section className="lv-my">
      <h2>Fasalladayda toos ah</h2>
      {rows.map(({ m, cls }) => (
        <div key={cls.id} className="card lv-my-row">
          <div>
            <Link to={`/live?class=${cls.id}`}>
              <b>{cls.title.replace(/\s+/g, " ")}</b>
            </Link>
            <p className="muted">
              {cls.start_date ? shortDate(cls.start_date) : "Dhawaan"}
              {cls.start_time ? ` · ${formatTime(cls.start_time)}` : ""}
              {" · "}
              {m.on_waitlist ? "Liiska sugitaanka" : m.status === "pending" ? "Lacag sugaya" : "Kursi waad haysataa"}
            </p>
          </div>
          {m.meet_link ? (
            <a className="btn btn-primary" href={m.meet_link} target="_blank" rel="noreferrer">
              Gal fasalka
            </a>
          ) : (
            !m.on_waitlist && m.status !== "pending" && <span className="muted">Linkiga Meet dhawaan</span>
          )}
        </div>
      ))}
    </section>
    </>
  );
}

/** "Wuxuu bilaabanayaa 15 Des · 5 maalmood kadib" (or "Wuu socdaa" once started). */
function whenLine(cls: LiveClass): string | null {
  if (!cls.start_date) return "Taariikhda bilowga dhawaan ayaa la sheegi doonaa";
  const d = daysUntil(cls);
  if (d !== null && d < 0) return `Wuxuu bilaabmay ${shortDate(cls.start_date)} · wuu socdaa`;
  const left = d === null ? "" : d > 1 ? ` · ${d} maalmood kadib` : d === 1 ? " · Berri" : " · Maanta";
  return `Wuxuu bilaabanayaa ${shortDate(cls.start_date)}${left}`;
}

/** "Bilow 17 Des · Sab – Arb · 10:00 AM" */
function dateLine(cls: LiveClass): string {
  const parts: string[] = [];
  if (cls.start_date) parts.push(`Bilow ${shortDate(cls.start_date)}`);
  if (cls.class_days.length) parts.push(dayRange(cls.class_days));
  if (cls.start_time) parts.push(formatTime(cls.start_time));
  return parts.join(" · ");
}
