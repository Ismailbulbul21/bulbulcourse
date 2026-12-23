import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { FreeService } from "../services/free.service";
import { LiveService } from "../services/live.service";
import { formatDate, formatTime, shortDuration } from "../lib/live";
import { lessonState, somaliaTime, timeLeft } from "../lib/free";
import Spinner from "../components/Spinner";
import ErrorMessage from "../components/ErrorMessage";
import type { FreeLesson } from "../types/db";
import "../free.css";

/** /cashar/<id>: one free live lesson. /cashar alone shows the next one, so it can stay in a TikTok bio. */
export default function FreeLessonPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const query = useQuery({ queryKey: ["free-lesson", lessonId ?? "next"], queryFn: () => FreeService.lesson(lessonId) });

  return (
    <div className="rd lv">
      {query.isPending ? (
        <Spinner label="Casharka ayaa la soo saarayaa…" />
      ) : query.isError ? (
        <ErrorMessage error={query.error} onRetry={() => query.refetch()} />
      ) : query.data ? (
        <Lesson key={query.data.id} lesson={query.data} />
      ) : (
        <section className="tl">
          <Video badge="Dhawaan" />
          <div className="tl-info"><h1>{lessonId ? "Casharkan lama helin" : "Cashar cusub dhawaan"}</h1></div>
          <div className="tl-side">
            <p>Hadda ma jiro cashar bilaash ah oo furan. Ilaa markaas:</p>
            <Offers />
          </div>
        </section>
      )}
    </div>
  );
}

interface Me {
  name: string;
  phone: string;
}
const meKey = (id: string) => `free-lesson-${id}`;

/** This phone's sign-up, so coming back shows the group button again. */
function readMe(id: string): Me | null {
  try {
    const m = JSON.parse(localStorage.getItem(meKey(id)) ?? "null");
    return m && typeof m.name === "string" && typeof m.phone === "string" ? m : null;
  } catch {
    return null;
  }
}
function saveMe(id: string, me: Me) {
  try {
    localStorage.setItem(meKey(id), JSON.stringify(me));
  } catch {
    /* Private browsing: they only have to type it again next time. */
  }
}

function Lesson({ lesson: l }: { lesson: FreeLesson }) {
  const [me, setMe] = useState<Me | null>(() => readMe(l.id));
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    const before = document.title;
    document.title = `${l.title} · BulbulCourses`;
    return () => {
      document.title = before;
    };
  }, [l.title]);

  const back = useQuery({
    queryKey: ["free-links", l.id, me?.phone],
    queryFn: () => FreeService.join(l.id, me!.name, me!.phone),
    enabled: Boolean(me),
  });
  const join = useMutation({
    mutationFn: (v: Me) => FreeService.join(l.id, v.name, v.phone),
    onSuccess: (_, v) => {
      saveMe(l.id, v);
      setMe(v);
      window.scrollTo(0, 0);
    },
    onError: (e) => setError((e as Error).message),
  });
  const links = join.data ?? back.data;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setError("Qor magacaaga.");
    if (phone.replace(/[^0-9]/g, "").length < 7) return setError("Qor lambarkaaga WhatsApp.");
    join.mutate({ name: name.trim(), phone });
  }

  const state = lessonState(l, now);
  const t = somaliaTime(l.starts_at);

  if (me && !links && !back.isError) return <Spinner label="Sugaya…" />;

  const open = l.is_open && state !== "ended";
  const time = `${formatTime(t.time)} (Soomaaliya)`;
  const lessonLink = state !== "ended" ? links?.lesson_link : "";
  return (
    <section className="tl">
      <Video
        badge={state === "running" ? "Hadda toos" : state === "ended" ? "Wuu dhammaaday" : "Cashar toos ah"}
        state={state}
        text={state === "upcoming" ? `Wuxuu bilaabmayaa ${timeLeft(l, now)}` : undefined}
        progress={state === "running" ? (now - Date.parse(l.starts_at)) / (l.duration_minutes * 60_000) : state === "ended" ? 1 : 0}
        href={lessonLink}
        onPlay={!links && open ? () => nameBox.current?.focus() : undefined}
      />
      <div className="tl-info">
        <h1>{l.title}</h1>
        <div className="tl-by">
          <img src="/teacher.jpg" alt="" width={40} height={40} />
          <p>
            <b>Ismail Bulbul · {shortDuration(l.duration_minutes)}</b>
            {t.day}, {formatDate(t.date).replace(/ \d+$/, "")}, {time}
          </p>
        </div>
      </div>

      <div className="tl-side">
        {links ? (
          <>
            <h2>{state === "ended" ? "Waad ku mahadsan tahay!" : "Waad is diiwaangelisay!"}</h2>
            <div>
              {state !== "ended" && (
                <p>Tallaabada ugu dambaysa: ku biir WhatsApp group-ka. Halkaas ayaan ku soo diri doonaa linkiga casharka.</p>
              )}
              <a className="tl-go tl-wa" href={links.whatsapp_link} target="_blank" rel="noreferrer">
                <WhatsAppIcon /> Ku biir WhatsApp group
              </a>
              {lessonLink && (
                <a className="tl-go" href={lessonLink} target="_blank" rel="noreferrer">Gal casharka</a>
              )}
              <p className="tl-note">Xubnaha kale ee group-ka way arki karaan lambarkaaga.</p>
            </div>
            {state === "ended" && <Offers />}
          </>
        ) : open ? (
          <form onSubmit={submit} noValidate>
            <h2>Kaalay casharka</h2>
            <p>Waa bilaash. Akoon uma baahnid.</p>
            <label>
              Magacaaga
              <input
                ref={nameBox}
                type="text"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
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
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setError(null);
                }}
              />
            </label>
            {error && <div className="error-box" role="alert">{error}</div>}
            <button type="submit" className="tl-go" disabled={join.isPending}>
              {join.isPending ? "Sug wax yar…" : "Waan daawanayaa"}
            </button>
          </form>
        ) : (
          <>
            <h2>{state === "ended" ? "Casharkan wuu dhammaaday" : "Diiwaangelintu way xiran tahay"}</h2>
            <Offers />
          </>
        )}
      </div>
      {l.description && (
        <div className="tl-text">
          <h2>Waxaad baran doonto</h2>
          <p>{l.description}</p>
        </div>
      )}
    </section>
  );
}

/** The teacher's photo as a live video that is about to start. The play button goes to the form, or opens the lesson. */
function Video({ badge, state, text, progress = 0, href, onPlay }: {
  badge: string;
  state?: "upcoming" | "running" | "ended";
  text?: string;
  /** 0 to 1; moves only while the lesson runs. */
  progress?: number;
  href?: string;
  onPlay?: () => void;
}) {
  const icon = <svg viewBox="0 0 24 24" aria-hidden><path d="M8 5l11 7-11 7z" fill="currentColor" /></svg>;
  return (
    <div className={`tl-video ${state ?? ""}`}>
      <img src="/teacher.jpg" alt="" />
      <span className="tl-badge">{badge}</span>
      {href ? (
        <a className="tl-play" href={href} target="_blank" rel="noreferrer" aria-label="Gal casharka">{icon}</a>
      ) : onPlay && (
        <button type="button" className="tl-play" onClick={onPlay} aria-label="Is diiwaangeli">{icon}</button>
      )}
      <div className="tl-bar">
        {text && <p>{text}</p>}
        <i><i style={{ width: `${Math.min(1, progress) * 100}%` }} /></i>
      </div>
    </div>
  );
}

/** What to do after the lesson: the paid group class first, when there is one. */
function Offers() {
  const classes = useQuery({ queryKey: ["live-classes"], queryFn: () => LiveService.listPublished() });
  const group = classes.data?.find((c) => c.registration_open);
  const offers = [
    ...(group ? [{ to: `/live?class=${group.id}`, title: "Fasalka kooxda", text: group.title.replace(/\s+/g, " ") }] : []),
    { to: "/live", title: "Macallin Gaar ah", text: "Adiga iyo macallinka oo keliya, 1-1" },
    { to: "/", title: "Koorsooyinka duuban", text: "Baro xilliga aad rabto" },
  ];
  return (
    <nav className="tl-offers" aria-label="Sii wad barashada">
      <h2>Sii wad barashada</h2>
      {offers.map((o, i) => (
        <Link key={o.to} to={o.to} className={i === 0 ? "first" : ""}>
          <b>{o.title}</b>
          <span>{o.text}</span>
        </Link>
      ))}
    </nav>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M20 11.8a8 8 0 0 1-11.7 7L4 20l1.2-4.2A8 8 0 1 1 20 11.8z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
      <path d="M9 8.3c-.6.5-.9 1.3-.5 2.2.8 2 2.3 3.5 4.3 4.3.9.4 1.7.1 2.2-.5l-1.5-1.5-1 .5c-.8-.4-1.4-1-1.8-1.8l.5-1z" fill="currentColor" />
    </svg>
  );
}
