import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LiveService, type RegistrationInput } from "../services/live.service";
import Spinner from "../components/Spinner";
import ErrorMessage from "../components/ErrorMessage";
import {
  CATEGORY_LABEL,
  LEVEL_LABEL,
  TIME_LABEL,
  formatDate,
  formatDuration,
  scheduleLine,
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

  return (
    <div className="rd">
      <section>
        <div className="rd-section-head rd-top-head">
          <h1>Fasallo Toos ah</h1>
          <p>
            Si toos ah iiga baro Google Meet, koox yar oo arday ah. Is diiwaangeli bilaash,
            waxaan kugula soo xiriiri doonaa WhatsApp.
          </p>
        </div>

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
          <div className="lv-grid">
            {classesQuery.data.map((c) => (
              <LiveClassCard key={c.id} cls={c} taken={seatsQuery.data?.[c.id] ?? 0} />
            ))}
          </div>
        )}
      </section>

      <section className="rd-section">
        <div className="rd-section-head">
          <h2>Sida ay u shaqeyso</h2>
        </div>
        <div className="rd-steps">
          <div className="rd-step">
            <b>1</b>
            <h3>Is diiwaangeli bilaash</h3>
            <p>Dooro fasalka, qor magacaaga iyo lambarkaaga WhatsApp. Akoon uma baahnid.</p>
          </div>
          <div className="rd-step">
            <b>2</b>
            <h3>Waan kula soo xiriiri doonaa</h3>
            <p>WhatsApp ayaan kuugu sheegi doonaa qiimaha iyo sida lacagta loo bixiyo.</p>
          </div>
          <div className="rd-step">
            <b>3</b>
            <h3>Ku biir fasalka</h3>
            <p>Markaad bixiso, waxaad heli doontaa link-ga Google Meet ee fasalka.</p>
          </div>
        </div>
      </section>
    </div>
  );
}

function LiveClassCard({ cls, taken }: { cls: LiveClass; taken: number }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<"registered" | "waitlist" | null>(null);
  const seatsLeft = Math.max(0, cls.seats - taken);
  const full = seatsLeft === 0;
  const schedule = scheduleLine(cls);
  const filled = Math.min(100, Math.round((taken / cls.seats) * 100));

  return (
    <article className={`lv-card lv-${cls.category}`}>
      <div className="lv-card-body">
        <span className="rd-chip lv-chip">{CATEGORY_LABEL[cls.category]}</span>
        <h3>{cls.title}</h3>
        {cls.description && <p className="lv-desc">{cls.description}</p>}

        <ul className="lv-facts">
          <li>
            <span aria-hidden>📅</span>
            {cls.start_date ? (
              <>Wuxuu bilaabanayaa <b>{formatDate(cls.start_date)}</b></>
            ) : (
              <>Taariikhda bilowga dhawaan ayaa la shaacin doonaa</>
            )}
          </li>
          {schedule && (
            <li>
              <span aria-hidden>🗓️</span>
              {schedule}
            </li>
          )}
          <li>
            <span aria-hidden>⏱️</span>
            Fasal kasta: {formatDuration(cls.duration_minutes)}
            {cls.weeks ? ` · ${cls.weeks} toddobaad` : ""}
          </li>
          <li>
            <span aria-hidden>🎥</span>
            Google Meet, si toos ah
          </li>
          <li>
            <span aria-hidden>💬</span>
            Qiimaha waxaan kuugu sheegi doonaa WhatsApp
          </li>
        </ul>

        <div className="lv-seats">
          <div className="lv-seats-text">
            {full ? (
              <b>Kuraasta way buuxsantay</b>
            ) : (
              <b>
                {seatsLeft} kursi ayaa haray
              </b>
            )}
            <span>
              {Math.min(taken, cls.seats)} / {cls.seats}
            </span>
          </div>
          <div className="lv-bar" aria-hidden>
            <i style={{ width: `${filled}%` }} />
          </div>
        </div>

        {result ? (
          <div className="lv-done">
            {result === "registered" ? (
              <>
                <b>✅ Waad is diiwaangelisay!</b>
                <span>Waxaan kugula soo xiriiri doonaa WhatsApp dhawaan.</span>
              </>
            ) : (
              <>
                <b>⏳ Waxaad ku jirtaa liiska sugitaanka</b>
                <span>
                  Haddii kursi banaanaado ama fasal cusub furmo, WhatsApp ayaan kugula soo
                  xiriiri doonaa.
                </span>
              </>
            )}
          </div>
        ) : !cls.registration_open ? (
          <span className="lv-closed">Diiwaangelinta fasalkan waa xiran tahay</span>
        ) : open ? (
          <RegistrationForm
            cls={cls}
            full={full}
            onDone={setResult}
            onCancel={() => setOpen(false)}
          />
        ) : (
          <button
            type="button"
            className={`rd-btn rd-btn-lg lv-cta ${full ? "lv-cta-wait" : "rd-btn-primary"}`}
            onClick={() => setOpen(true)}
          >
            {full ? "Ku biir liiska sugitaanka" : "Is diiwaangeli bilaash"}
          </button>
        )}
      </div>
    </article>
  );
}

function RegistrationForm({
  cls,
  full,
  onDone,
  onCancel,
}: {
  cls: LiveClass;
  full: boolean;
  onDone: (result: "registered" | "waitlist") => void;
  onCancel: () => void;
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

  const submit = useMutation({
    mutationFn: () => LiveService.register(cls.id, form),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["live-seats"] });
      onDone(result);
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
    <form className="lv-form" onSubmit={handleSubmit} noValidate>
      {full && (
        <p className="lv-form-note">
          Kuraasta way buuxsantay. Waxaad geli doontaa liiska sugitaanka.
        </p>
      )}
      <label>
        Magacaaga
        <input
          type="text"
          autoComplete="name"
          maxLength={80}
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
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

      {error && <div className="error-box">{error}</div>}

      <div className="lv-form-actions">
        <button
          type="submit"
          className={`rd-btn rd-btn-lg lv-cta ${full ? "lv-cta-wait" : "rd-btn-primary"}`}
          disabled={submit.isPending}
        >
          {submit.isPending
            ? "Waa la dirayaa…"
            : full
              ? "Ku biir liiska sugitaanka"
              : "Is diiwaangeli"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Ka noqo
        </button>
      </div>
    </form>
  );
}
