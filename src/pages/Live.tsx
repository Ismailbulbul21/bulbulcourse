import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LiveService, type RegistrationInput } from "../services/live.service";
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
  startsIn,
} from "../lib/live";
import type { LiveClass, LiveLevel, LivePreferredTime } from "../types/db";

/**
 * Fasallo Toos ah: live group classes on Google Meet. Visitors register for
 * free without an account; Ismail contacts them on WhatsApp about the price
 * and payment. Phone numbers are readable only by the admin.
 */
export default function Live() {
  const classesQuery = useQuery({
    queryKey: ["live-classes"],
    queryFn: () => LiveService.listPublished(),
  });
  const seatsQuery = useQuery({
    queryKey: ["live-seats"],
    queryFn: () => LiveService.seatsTaken(),
  });
  const [registering, setRegistering] = useState<LiveClass | null>(null);

  return (
    <div className="rd lv">
      <header className="lv-head">
        <span className="lv-eyebrow">
          <i /> Toos · Google Meet
        </span>
        <h1>Fasallo Toos ah</h1>
        <p>
          Si toos ah iiga baro, koox yar oo arday ah. Is diiwaangeli bilaash, waxaan kugula soo
          xiriiri doonaa WhatsApp.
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
        <div className="lv-list">
          {classesQuery.data.map((c) => (
            <LiveClassCard
              key={c.id}
              cls={c}
              taken={seatsQuery.data?.[c.id] ?? 0}
              onRegister={() => setRegistering(c)}
            />
          ))}
        </div>
      )}

      <section className="lv-teacher">
        <img src="/teacher.jpg" alt="Ismail Bulbul" width={88} height={88} />
        <div>
          <span className="lv-teacher-label">Macallinkaaga</span>
          <h3>Ismail Bulbul</h3>
          <p>Wuxuu dhisay apps ku jira Google Play, wuxuuna ku baraa sida AI loogu dhiso.</p>
        </div>
      </section>

      {registering && (
        <RegistrationSheet
          cls={registering}
          full={(seatsQuery.data?.[registering.id] ?? 0) >= registering.seats}
          onClose={() => setRegistering(null)}
        />
      )}
    </div>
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

function LiveClassCard({
  cls,
  taken,
  onRegister,
}: {
  cls: LiveClass;
  taken: number;
  onRegister: () => void;
}) {
  const seatsLeft = Math.max(0, cls.seats - taken);
  const full = seatsLeft === 0;
  const filled = Math.min(100, Math.round((Math.min(taken, cls.seats) / cls.seats) * 100));
  const countdown = startsIn(cls);
  const points = learnPoints(cls.description);
  const date = cls.start_date ? dateParts(cls.start_date) : null;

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
            <span className="lv-tag">{CATEGORY_LABEL[cls.category]}</span>
            {countdown && <span className="lv-countdown">{countdown}</span>}
          </div>
          <h2>{cls.title.replace(/\s+/g, " ")}</h2>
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
          <ChatIcon /> Qiimaha WhatsApp ayaan kuugu sheegi doonaa
        </span>
      </div>

      <div className="lv-foot">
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
        {cls.registration_open ? (
          <button
            type="button"
            className={`lv-cta ${full ? "lv-cta-wait" : ""}`}
            onClick={onRegister}
          >
            {full ? "Ku biir liiska sugitaanka" : "Is diiwaangeli bilaash"}
          </button>
        ) : (
          <span className="lv-closed">Diiwaangelinta waa xiran tahay</span>
        )}
      </div>
    </article>
  );
}

function RegistrationSheet({
  cls,
  full,
  onClose,
}: {
  cls: LiveClass;
  full: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<RegistrationInput>({
    name: "",
    phone: "",
    city: "",
    level: "" as LiveLevel,
    preferred_time: "" as LivePreferredTime,
  });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<"registered" | "waitlist" | null>(null);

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
    mutationFn: () => LiveService.register(cls.id, form),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["live-seats"] });
      setResult(r);
    },
    onError: (e) => setError((e as Error).message),
  });

  function set<K extends keyof RegistrationInput>(key: K, value: RegistrationInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setError(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 2) return setError("Fadlan qor magacaaga.");
    if (form.phone.replace(/[^0-9]/g, "").length < 7)
      return setError("Fadlan si sax ah u qor lambarkaaga WhatsApp.");
    if (!form.level) return setError("Fadlan dooro heerkaaga.");
    if (!form.preferred_time) return setError("Fadlan dooro waqtiga kuu fiican.");
    submit.mutate();
  }

  return (
    <div className="lv-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`lv-sheet lv-${cls.category}`} role="dialog" aria-modal="true" aria-labelledby="lv-sheet-title">
        <button type="button" className="lv-sheet-close" onClick={onClose} aria-label="Xir">
          ×
        </button>
        <span className="lv-tag">{CATEGORY_LABEL[cls.category]}</span>
        <h2 id="lv-sheet-title">{cls.title.replace(/\s+/g, " ")}</h2>

        {result ? (
          <div className="lv-done">
            {result === "registered" ? (
              <>
                <span className="lv-done-icon">✓</span>
                <b>Waad is diiwaangelisay!</b>
                <p>Waxaan kugula soo xiriiri doonaa WhatsApp dhawaan.</p>
              </>
            ) : (
              <>
                <span className="lv-done-icon lv-done-wait">⏳</span>
                <b>Waxaad ku jirtaa liiska sugitaanka</b>
                <p>
                  Haddii kursi banaanaado ama fasal cusub furmo, WhatsApp ayaan kugula soo
                  xiriiri doonaa.
                </p>
              </>
            )}
            <button type="button" className="lv-cta" onClick={onClose}>
              Xir
            </button>
          </div>
        ) : (
          <form className="lv-form" onSubmit={handleSubmit} noValidate>
            <p className="lv-form-intro">
              {full
                ? "Kuraasta way buuxsantay. Waxaad geli doontaa liiska sugitaanka."
                : "Bilaash ah, akoon uma baahnid. Waxaan kugula soo xiriiri doonaa WhatsApp."}
            </p>
            <label>
              Magacaaga
              <input
                type="text"
                autoComplete="name"
                maxLength={80}
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                autoFocus
              />
            </label>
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
              />
            </label>
            <label>
              Magaalada / dalka
              <input
                type="text"
                placeholder="tusaale: Muqdisho"
                maxLength={80}
                value={form.city}
                onChange={(e) => set("city", e.target.value)}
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

            {error && <div className="error-box">{error}</div>}

            <button
              type="submit"
              className={`lv-cta ${full ? "lv-cta-wait" : ""}`}
              disabled={submit.isPending}
            >
              {submit.isPending ? "Waa la dirayaa…" : full ? "Ku biir liiska sugitaanka" : "Is diiwaangeli"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
