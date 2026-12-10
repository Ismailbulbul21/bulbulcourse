import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { LiveService, type MyLiveClass, type RegistrationInput } from "../services/live.service";
import { useAuthStore } from "../stores/authStore";
import { PAYMENT_CHANNELS } from "../schemas/course.schema";
import LiveClassCard from "../components/LiveClassCard";
import { formatPrice } from "../components/CourseCard";
import Spinner from "../components/Spinner";
import ErrorMessage from "../components/ErrorMessage";
import {
  CATEGORY_LABEL,
  DAY_SHORT,
  LEVEL_LABEL,
  TIME_LABEL,
  WEEK_ORDER,
  dayRange,
  daysUntil,
  formatTime,
  learnPoints,
  shortDate,
  shortDuration,
} from "../lib/live";
import type { LiveClass, LiveLevel, LivePreferredTime, PaymentChannel } from "../types/db";

/** Published classes, seats taken and the course covers shown on the cards. */
function useLiveData() {
  const classesQuery = useQuery({
    queryKey: ["live-classes"],
    queryFn: () => LiveService.listPublished(),
  });
  const seatsQuery = useQuery({
    queryKey: ["live-seats"],
    queryFn: () => LiveService.seatsTaken(),
  });
  const coversQuery = useQuery({
    queryKey: ["live-covers"],
    queryFn: () => LiveService.courseCovers(),
  });
  return {
    classesQuery,
    taken: (id: string) => seatsQuery.data?.[id] ?? 0,
    cover: (c: LiveClass) => coversQuery.data?.[c.category] ?? null,
  };
}

function CardGrid({
  classes,
  taken,
  cover,
  onRegister,
}: {
  classes: LiveClass[];
  taken: (id: string) => number;
  cover: (c: LiveClass) => string | null;
  onRegister: (c: LiveClass) => void;
}) {
  return (
    <div className="lc-grid">
      {classes.map((c) => (
        <LiveClassCard key={c.id} cls={c} taken={taken(c.id)} cover={cover(c)} onRegister={() => onRegister(c)} />
      ))}
    </div>
  );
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
 * Fasallo Toos ah: live group classes on Google Meet. Students log in, then
 * pay for a seat (pay-live-class edge function) or sign up free for a free
 * class or the waiting list. Phone numbers are readable only by the admin.
 */
export default function Live() {
  const { classesQuery, taken, cover } = useLiveData();
  const [registering, setRegistering] = useState<LiveClass | null>(null);

  return (
    <div className="rd lv">
      <header className="lv-head">
        <span className="lv-eyebrow">
          <i /> Toos · Google Meet
        </span>
        <h1>Fasallo Toos ah</h1>
        <p>
          Si toos ah iiga baro Google Meet, koox yar oo arday ah. Qabso kursigaaga, kadibna
          linkiga fasalka halkan ayaad ka heli doontaa.
        </p>
      </header>

      {classesQuery.isPending ? (
        <Spinner label="Fasallada ayaa la soo saarayaa…" />
      ) : classesQuery.isError ? (
        <ErrorMessage error={classesQuery.error} onRetry={() => classesQuery.refetch()} />
      ) : classesQuery.data.length === 0 ? (
        <div className="empty-state">
          <h3>Fasallo cusub ayaa dhawaan furmaya</h3>
          <p>Dib u soo eeg wax yar kadib.</p>
        </div>
      ) : (
        <CardGrid classes={classesQuery.data} taken={taken} cover={cover} onRegister={setRegistering} />
      )}

      <TeacherBox />

      {registering && (
        <RegistrationSheet
          cls={registering}
          full={taken(registering.id) >= registering.seats}
          onClose={() => setRegistering(null)}
        />
      )}
    </div>
  );
}

/** /live/:classId — everything about one class, opened from its card. */
export function LiveClassPage() {
  const { classId } = useParams<{ classId: string }>();
  const { classesQuery, taken, cover } = useLiveData();
  const [params, setParams] = useSearchParams();
  // ?register=1 — back from log-in or sign-up: open the sheet again.
  const [registering, setRegistering] = useState(params.get("register") === "1");
  const mine = useMyLiveClasses().data?.find((m) => m.class_id === classId);
  useEffect(() => {
    if (params.get("register")) setParams({}, { replace: true });
  }, [params, setParams]);

  if (classesQuery.isPending) return <Spinner label="Fasalka ayaa la soo saarayaa…" />;
  if (classesQuery.isError) {
    return <ErrorMessage error={classesQuery.error} onRetry={() => classesQuery.refetch()} />;
  }
  const cls = classesQuery.data.find((c) => c.id === classId);
  if (!cls) {
    return (
      <div className="rd lv">
        <div className="empty-state">
          <h3>Fasalkan lama helin</h3>
          <p>
            <Link to="/live">← Dhammaan fasallada toos ah</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rd lv">
      <Link to="/live" className="lv-back">← Fasallo Toos ah</Link>
      <ClassHero
        cls={cls}
        taken={taken(cls.id)}
        cover={cover(cls)}
        mine={mine}
        onRegister={() => setRegistering(true)}
      />
      <ClassMore cls={cls} />
      {registering && (
        <RegistrationSheet cls={cls} full={taken(cls.id) >= cls.seats} onClose={() => setRegistering(false)} />
      )}
    </div>
  );
}

/** "Fasallo Toos ah" row for the home page; renders nothing when there are no classes. */
export function LiveRow() {
  const { classesQuery, taken, cover } = useLiveData();
  const [registering, setRegistering] = useState<LiveClass | null>(null);
  if (!classesQuery.data || classesQuery.data.length === 0) return null;

  return (
    <section className="rd-section lv-row">
      <div className="rd-section-head lv-row-head">
        <h2>Fasallo Toos ah</h2>
        <Link to="/live">Dhammaan →</Link>
      </div>
      <CardGrid classes={classesQuery.data.slice(0, 3)} taken={taken} cover={cover} onRegister={setRegistering} />
      {registering && (
        <RegistrationSheet
          cls={registering}
          full={taken(registering.id) >= registering.seats}
          onClose={() => setRegistering(null)}
        />
      )}
    </section>
  );
}

// ── Icons (line style, inherit the text color) ─────────────────────
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}
const CheckIcon = () => (
  <Icon>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

/** Class page, first screen: everything needed to decide, and a big button. */
function ClassHero({
  cls,
  taken,
  cover,
  mine,
  onRegister,
}: {
  cls: LiveClass;
  taken: number;
  cover: string | null;
  mine: MyLiveClass | undefined;
  onRegister: () => void;
}) {
  const seatsLeft = Math.max(0, cls.seats - taken);
  const full = seatsLeft === 0;
  const filled = Math.min(100, Math.round((Math.min(taken, cls.seats) / cls.seats) * 100));
  const countdown = shortCountdown(cls);
  const hasPrice = (cls.price ?? 0) > 0;
  const price = hasPrice ? formatPrice(cls.price!, cls.currency) : "Bilaash";
  const label = !cls.registration_open
    ? "Diiwaangelinta waa xiran tahay"
    : full
      ? "Ku biir liiska sugitaanka"
      : hasPrice
        ? `Is diiwaangeli · ${price}`
        : "Is diiwaangeli bilaash";

  // On phones, a bar with the button stays at the bottom once the big button scrolls away.
  const btnRef = useRef<HTMLDivElement>(null);
  const [btnVisible, setBtnVisible] = useState(true);
  useEffect(() => {
    const el = btnRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setBtnVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const button = (
    <button
      type="button"
      className={`cp-btn ${full ? "cp-btn-wait" : ""}`}
      disabled={!cls.registration_open}
      onClick={onRegister}
    >
      {label}
      {cls.registration_open && <span aria-hidden>→</span>}
    </button>
  );

  return (
    <section className="cp">
      <div className="cp-head">
        {cover && <img className="cp-thumb" src={cover} alt="" />}
        <div className="cp-head-text">
          <div className="cp-tags">
            <span className="cp-live">● Toos · Google Meet</span>
            {countdown && <span className="cp-count">{countdown}</span>}
          </div>
          <h1>{cls.title.replace(/\s+/g, " ")}</h1>
          <div className="cp-teacher">
            <img src="/teacher.jpg" alt="" width={28} height={28} />
            <span>
              Macallinkaaga · <b>Ismail Bulbul</b>
            </span>
          </div>
        </div>
      </div>

      <div className="cp-facts">
        <div>
          <span>Bilow</span>
          <b>{cls.start_date ? shortDate(cls.start_date) : "Dhawaan"}</b>
        </div>
        <div>
          <span>Maalmaha</span>
          <b>{dayRange(cls.class_days) || "Dhawaan"}</b>
        </div>
        <div>
          <span>Saacadda</span>
          <b>{cls.start_time ? formatTime(cls.start_time) : "Dhawaan"}</b>
          {cls.start_time && <small>Waqtiga Soomaaliya</small>}
        </div>
        <div>
          <span>Muddada</span>
          <b>{cls.weeks ? `${cls.weeks} toddobaad` : "Dhawaan"}</b>
          <small>{shortDuration(cls.duration_minutes)} fasal kasta</small>
        </div>
      </div>

      <div className="cp-buy">
        <div className="cp-price">
          <span>Qiimaha</span>
          <b>{price}</b>
        </div>
        <div className="cp-seats">
          <b className={full ? "cp-seats-full" : ""}>
            {full ? "Kuraasta way buuxsantay" : `${seatsLeft} kursi ayaa haray`}
          </b>
          <i aria-hidden>
            <em style={{ width: `${filled}%` }} />
          </i>
        </div>
      </div>

      <div ref={btnRef}>{mine ? <MineBox mine={mine} /> : button}</div>

      {!mine && cls.registration_open && (
        <div className={`cp-sticky ${btnVisible ? "" : "cp-sticky-on"}`} aria-hidden={btnVisible}>
          <div>
            <b>{price}</b>
            <span>{full ? "Liiska sugitaanka" : `${seatsLeft} kursi ayaa haray`}</span>
          </div>
          {button}
        </div>
      )}
    </section>
  );
}

/** Class page, below the first screen: what you'll learn and the class days. */
function ClassMore({ cls }: { cls: LiveClass }) {
  const points = learnPoints(cls.description);
  return (
    <div className="cp-more">
      {points.length > 0 && (
        <section className="cp-box">
          <h2>Waxaad baran doontaa</h2>
          <ul className="cp-learn">
            {points.map((p, i) => (
              <li key={i}>
                <CheckIcon />
                {p}
              </li>
            ))}
          </ul>
        </section>
      )}
      {cls.class_days.length > 0 && (
        <section className="cp-box">
          <h2>Maalmaha fasalka</h2>
          <div className="cp-week">
            {WEEK_ORDER.map((d) => (
              <span key={d} className={cls.class_days.includes(d) ? "on" : ""}>
                {DAY_SHORT[d]}
              </span>
            ))}
          </div>
          <p className="muted">Fasal kasta wuxuu socdaa {shortDuration(cls.duration_minutes)}, si toos ah Google Meet.</p>
        </section>
      )}
      <TeacherBox />
    </div>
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

  const back = `/live/${cls.id}?register=1`;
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
            <Link to={`/live/${cls.id}`}>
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

function shortCountdown(cls: LiveClass): string | null {
  const d = daysUntil(cls);
  if (d === null || d < 0) return null;
  return d > 1 ? `${d} maalmood kadib` : d === 1 ? "Berri" : "Maanta";
}
