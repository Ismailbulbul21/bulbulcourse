import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { LiveService, type MyLiveClass, type RegistrationInput } from "../services/live.service";
import { useAuthStore } from "../stores/authStore";
import { PAYMENT_CHANNELS } from "../schemas/course.schema";
import { formatPrice } from "../components/CourseCard";
import "../live.css";
import Spinner from "../components/Spinner";
import ErrorMessage from "../components/ErrorMessage";
import {
  CATEGORY_LABEL,
  DAY_SHORT,
  LEVEL_LABEL,
  TIME_LABEL,
  WEEK_ORDER,
  dateParts,
  formatTime,
  learnPoints,
  shortDate,
  shortDuration,
  daysUntil,
} from "../lib/live";
import type { LiveClass, LiveLevel, LivePreferredTime, PaymentChannel } from "../types/db";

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
 * Fasallo Toos ah: live group classes on Google Meet, shown in full on this
 * page (tabs pick the class when there are several). Students log in, then
 * pay for a seat (pay-live-class edge function) or sign up free for a free
 * class or the waiting list. Phone numbers are readable only by the admin.
 * ?class=<id> picks a class; ?register=1 (back from log-in) opens the sheet.
 */
export default function Live() {
  const { classesQuery, taken } = useLiveData();
  const mineQuery = useMyLiveClasses();
  const [params, setParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(params.get("class"));
  const [registering, setRegistering] = useState(params.get("register") === "1");
  useEffect(() => {
    if (params.get("register")) setParams({}, { replace: true });
  }, [params, setParams]);

  const classes = classesQuery.data ?? [];
  const cls = classes.find((c) => c.id === selectedId) ?? classes[0];
  const mine = cls ? mineQuery.data?.find((m) => m.class_id === cls.id) : undefined;

  return (
    <div className="rd lv">
      {classesQuery.isPending ? (
        <Spinner label="Fasallada ayaa la soo saarayaa…" />
      ) : classesQuery.isError ? (
        <ErrorMessage error={classesQuery.error} onRetry={() => classesQuery.refetch()} />
      ) : !cls ? (
        <div className="empty-state">
          <h1>Fasallo Toos ah</h1>
          <h3>Fasallo cusub ayaa dhawaan furmaya</h3>
          <p>Dib u soo eeg wax yar kadib.</p>
        </div>
      ) : (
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
        </>
      )}

      <TeacherBox />

      {registering && cls && (
        <RegistrationSheet
          cls={cls}
          full={taken(cls.id) >= cls.seats}
          onClose={() => setRegistering(false)}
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
}: {
  cls: LiveClass;
  full: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const mineQuery = useMyLiveClasses();
  const mine = mineQuery.data?.find((m) => m.class_id === cls.id);
  const [full, setFull] = useState(fullAtOpen);
  const paid = (cls.price ?? 0) > 0 && !full;
  const [form, setForm] = useState<RegistrationInput>({
    phone: "",
    level: "" as LiveLevel,
    preferred_time: "" as LivePreferredTime,
  });
  const [channel, setChannel] = useState<PaymentChannel>("EVC");
  const [wallet, setWallet] = useState("");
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
      if (!paid) return LiveService.register(cls.id, form);
      const r = await LiveService.pay(cls.id, form, channel, wallet);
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

  function set<K extends keyof RegistrationInput>(key: K, value: RegistrationInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setError(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.phone.replace(/[^0-9]/g, "").length < 7)
      return setError("Fadlan si sax ah u qor lambarkaaga WhatsApp.");
    if (!form.level) return setError("Fadlan dooro heerkaaga.");
    if (!form.preferred_time) return setError("Fadlan dooro waqtiga kuu fiican.");
    if (paid && wallet.replace(/[^0-9]/g, "").length < 7)
      return setError("Fadlan qor lambarka lacagta ka bixi doonta.");
    submit.mutate();
  }

  const back = `/live?class=${cls.id}&register=1`;
  const activeChannel = PAYMENT_CHANNELS.find((c) => c.value === channel) ?? PAYMENT_CHANNELS[0];
  const price = cls.price != null ? formatPrice(cls.price, cls.currency) : null;

  let body: ReactNode;
  if (!user) {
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
  } else if (!result && mine) {
    body = <MineBox mine={mine} onClose={onClose} />;
  } else if (!result && mineQuery.isPending) {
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
      <form className="lv-form" onSubmit={handleSubmit} noValidate>
        <p className="lv-form-intro">
          {full
            ? "Kuraasta way buuxsantay. Waxaad geli doontaa liiska sugitaanka, bilaash."
            : paid
              ? `Qiimaha: ${price}. Ku bixi EVC Plus, ZAAD ama Sahal, kursigaagu isla markiiba waa diyaar.`
              : "Fasalkan waa bilaash."}
        </p>
        <label>
          Lambarka WhatsApp
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="061 234 5678 ama +252…"
            maxLength={20}
            value={form.phone}
            onChange={(e) => set("phone", e.target.value)}
            autoFocus
          />
        </label>
        <div className="lv-form-row">
          <label>
            Heerkaaga
            <select value={form.level} onChange={(e) => set("level", e.target.value as LiveLevel)}>
              <option value="" disabled>
                Dooro…
              </option>
              {(Object.keys(LEVEL_LABEL) as LiveLevel[]).map((k) => (
                <option key={k} value={k}>
                  {LEVEL_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Waqtiga kuu fiican
            <select
              value={form.preferred_time}
              onChange={(e) => set("preferred_time", e.target.value as LivePreferredTime)}
            >
              <option value="" disabled>
                Dooro…
              </option>
              {(Object.keys(TIME_LABEL) as LivePreferredTime[]).map((k) => (
                <option key={k} value={k}>
                  {TIME_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {paid && (
          <div className="lv-pay">
            <span className="lv-pay-label">Ku bixi</span>
            <div className="lv-pay-channels" role="radiogroup" aria-label="Habka lacag bixinta">
              {PAYMENT_CHANNELS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={channel === c.value}
                  className={channel === c.value ? "on" : ""}
                  onClick={() => setChannel(c.value)}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <label>
              Lambarka {activeChannel.label}
              <input
                type="tel"
                inputMode="tel"
                placeholder={activeChannel.placeholder}
                maxLength={20}
                value={wallet}
                onChange={(e) => {
                  setWallet(e.target.value);
                  setError(null);
                }}
              />
            </label>
          </div>
        )}

        {error && <div className="error-box">{error}</div>}

        {submit.isPending && paid && (
          <p className="lv-pay-wait">📱 Codsi ayaa taleefankaaga u soo diray. Geli PIN-kaaga si aad u ansixiso…</p>
        )}

        <button
          type="submit"
          className={`lv-cta ${full ? "lv-cta-wait" : ""}`}
          disabled={submit.isPending}
        >
          {submit.isPending
            ? paid
              ? "Sugaya ansixinta…"
              : "Waa la dirayaa…"
            : full
              ? "Ku biir liiska sugitaanka"
              : paid
                ? `Bixi ${price}`
                : "Is diiwaangeli"}
        </button>
      </form>
    );
  }

  return (
    <div className="lv-overlay" onMouseDown={(e) => e.target === e.currentTarget && !submit.isPending && onClose()}>
      <div className={`lv-sheet lv-${cls.category}`} role="dialog" aria-modal="true" aria-labelledby="lv-sheet-title">
        <button type="button" className="lv-sheet-close" onClick={onClose} aria-label="Xir" disabled={submit.isPending}>
          ×
        </button>
        <span className="lv-tag">{CATEGORY_LABEL[cls.category]}</span>
        <h2 id="lv-sheet-title">{cls.title.replace(/\s+/g, " ")}</h2>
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
  if (rows.length === 0) return null;

  return (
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
