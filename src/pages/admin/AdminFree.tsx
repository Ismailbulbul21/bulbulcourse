import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { FreeService, type FreeLessonFull, type FreeLessonInput } from "../../services/free.service";
import { formatDate, formatTime, whatsappChatUrl } from "../../lib/live";
import { fromSomalia, lessonState, somaliaTime } from "../../lib/free";
import Spinner from "../../components/Spinner";
import ErrorMessage from "../../components/ErrorMessage";
import "../../solo.css";
import "../../free.css";

const pageUrl = (id?: string) => `${window.location.origin}/cashar${id ? `/${id}` : ""}`;

/** Admin > Free live lessons: create a lesson, share its page, see who registered. */
export default function AdminFree() {
  const query = useQuery({ queryKey: ["admin-free"], queryFn: () => FreeService.adminList(), refetchInterval: 60_000 });
  const [creating, setCreating] = useState(false);

  if (query.isPending) return <Spinner label="Loading lessons…" />;
  if (!query.data) return <ErrorMessage error={query.error} onRetry={() => query.refetch()} />;

  const coming = query.data.filter((l) => lessonState(l) !== "ended").reverse();
  const past = query.data.filter((l) => lessonState(l) === "ended");

  return (
    <div className="page soa">
      <p><Link to="/admin">← My Courses</Link></p>
      <div className="admin-hero">
        <div>
          <p className="wizard-step">Creator Studio</p>
          <h1>Free live lessons</h1>
        </div>
        {!creating && (
          <button type="button" className="btn btn-primary btn-lg" onClick={() => setCreating(true)}>+ New lesson</button>
        )}
      </div>

      {creating && (
        <div className="card">
          <LessonForm lastGroup={query.data[0]?.links?.whatsapp_link} onClose={() => setCreating(false)} />
        </div>
      )}

      <div className="fl-bio">
        <span>One link that always opens your next lesson, good for your TikTok bio:</span>
        <CopyLink url={pageUrl()} />
      </div>

      <h2>Coming up</h2>
      {coming.length === 0 ? (
        <p className="soa-empty">No lesson planned. Press "+ New lesson".</p>
      ) : (
        <div className="soa-list">{coming.map((l) => <LessonCard key={l.id} l={l} />)}</div>
      )}
      {past.length > 0 && (
        <>
          <h2>Finished</h2>
          <div className="soa-list">{past.map((l) => <LessonCard key={l.id} l={l} />)}</div>
        </>
      )}
    </div>
  );
}

function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
    window.setTimeout(() => setCopied(null), 2000);
  }
  return (
    <span className="fl-copy">
      <code>{url.replace(/^https?:\/\//, "")}</code>
      <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>
        {copied === null ? "Copy link" : copied ? "Copied" : "Select and copy it"}
      </button>
    </span>
  );
}

function LessonCard({ l }: { l: FreeLessonFull }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin-free"] });
  const [view, setView] = useState<"edit" | "people" | null>(null);
  const t = somaliaTime(l.starts_at);
  const state = lessonState(l);
  const toggle = useMutation({
    mutationFn: () => FreeService.save(l.id, { ...l, whatsapp_link: l.links!.whatsapp_link, lesson_link: l.links!.lesson_link, is_open: !l.is_open }),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: () => FreeService.remove(l.id), onSuccess: refresh });
  const error = toggle.error ?? remove.error;

  if (view === "edit") {
    return <article className="card"><LessonForm lesson={l} onClose={() => setView(null)} /></article>;
  }
  return (
    <article className="card soa-card">
      <div className="fl-head">
        <div>
          <h3>{l.title}</h3>
          <p>{t.day}, {formatDate(t.date)} · {formatTime(t.time)}</p>
        </div>
        <span className="fl-count"><b>{l.signups}</b>registered</span>
      </div>
      {state !== "ended" && <CopyLink url={pageUrl(l.id)} />}
      <div className="soa-actions">
        <button type="button" className="btn btn-primary btn-sm" aria-expanded={view === "people"} onClick={() => setView(view ? null : "people")}>
          {view ? "Hide people" : "See people"}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setView("edit")}>Edit</button>
        {state !== "ended" && (
          <button
            type="button"
            role="switch"
            aria-checked={l.is_open}
            aria-label={`${l.title}: registration`}
            className="soa-switch"
            disabled={!l.links || toggle.isPending}
            onClick={() => toggle.mutate()}
          >
            <i />
            {l.is_open ? "Open" : "Closed"}
          </button>
        )}
        {(state === "ended" || l.signups === 0) && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={remove.isPending}
            onClick={() => window.confirm(`Delete "${l.title}" and its ${l.signups} registered people? This cannot be undone.`) && remove.mutate()}
          >
            Delete
          </button>
        )}
      </div>
      {error && <div className="error-box">{(error as Error).message}</div>}
      {view === "people" && <People lessonId={l.id} />}
    </article>
  );
}

function People({ lessonId }: { lessonId: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["free-signups", lessonId], queryFn: () => FreeService.signups(lessonId), staleTime: 0 });
  const remove = useMutation({
    mutationFn: (id: string) => FreeService.removeSignup(id),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["free-signups", lessonId] }),
        queryClient.invalidateQueries({ queryKey: ["admin-free"] }),
      ]),
  });
  if (query.isPending) return <Spinner label="Loading people…" />;
  if (query.isError) return <ErrorMessage error={query.error} onRetry={() => query.refetch()} />;
  if (query.data.length === 0) return <p className="muted">Nobody yet. Share the link.</p>;
  return (
    <>
      <ul className="fl-people">
        {query.data.map((p) => (
          <li key={p.id}>
            <span><b>{p.name}</b>+{p.phone}</span>
            <a className="btn btn-sm lva-wa" href={whatsappChatUrl(p.phone)} target="_blank" rel="noreferrer">WhatsApp</a>
            <button
              type="button"
              className="soa-x"
              aria-label={`Remove ${p.name}`}
              disabled={remove.isPending}
              onClick={() => window.confirm(`Remove ${p.name} from the list?`) && remove.mutate(p.id)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {remove.error && <div className="error-box">{(remove.error as Error).message}</div>}
    </>
  );
}

const WHATSAPP = /^https:\/\/(chat\.whatsapp\.com|(www\.)?whatsapp\.com)\/\S+$/;

function LessonForm({ lesson, lastGroup, onClose }: { lesson?: FreeLessonFull; lastGroup?: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const at = lesson ? somaliaTime(lesson.starts_at) : null;
  const [v, setV] = useState({
    title: lesson?.title ?? "",
    description: lesson?.description ?? "",
    date: at?.date ?? "",
    time: at?.time ?? "20:00",
    duration: String(lesson?.duration_minutes ?? 60),
    whatsapp: lesson?.links?.whatsapp_link ?? lastGroup ?? "",
    link: lesson?.links?.lesson_link ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => {
    setV({ ...v, [k]: e.target.value });
    setError(null);
  };
  const save = useMutation({
    mutationFn: (input: FreeLessonInput) => FreeService.save(lesson?.id ?? null, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin-free"] });
      void queryClient.invalidateQueries({ queryKey: ["free-lesson"] });
      onClose();
    },
    onError: (e) => setError((e as Error).message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (v.title.trim().length < 2) return setError("Write a title.");
    if (!v.date || !v.time) return setError("Choose the date and time.");
    if (!WHATSAPP.test(v.whatsapp.trim())) return setError("Paste the group's invite link. It starts with https://chat.whatsapp.com/");
    if (v.link.trim() && !/^https:\/\/\S+$/.test(v.link.trim())) return setError("The lesson link must start with https://");
    save.mutate({
      title: v.title,
      description: v.description,
      starts_at: fromSomalia(v.date, v.time),
      duration_minutes: Number(v.duration),
      is_open: lesson?.is_open ?? true,
      whatsapp_link: v.whatsapp,
      lesson_link: v.link,
    });
  }

  return (
    <form className="soa-form fl-form" onSubmit={submit} noValidate>
      <h3>{lesson ? "Edit lesson" : "New free lesson"}</h3>
      <label>
        Title (students see this)
        <input type="text" maxLength={120} placeholder="Samee website adigoo AI isticmaalaya" value={v.title} onChange={set("title")} />
      </label>
      <div className="fl-row">
        <label>Date<input type="date" value={v.date} onChange={set("date")} /></label>
        <label>Time (Somalia)<input type="time" value={v.time} onChange={set("time")} /></label>
        <label>
          Length
          <select value={v.duration} onChange={set("duration")}>
            {[...new Set([30, 45, 60, 90, 120, lesson?.duration_minutes ?? 60])].sort((a, b) => a - b).map((m) => (
              <option key={m} value={m}>{m} minutes</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        WhatsApp group invite link
        <input type="url" maxLength={300} placeholder="https://chat.whatsapp.com/…" value={v.whatsapp} onChange={set("whatsapp")} />
      </label>
      <label>
        Google Meet or YouTube link (optional, can be added later)
        <input type="url" maxLength={300} placeholder="https://meet.google.com/…" value={v.link} onChange={set("link")} />
      </label>
      <label>
        What they will learn (optional)
        <textarea rows={3} maxLength={600} value={v.description} onChange={set("description")} />
      </label>
      {error && <div className="error-box" role="alert">{error}</div>}
      <div className="soa-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={save.isPending}>
          {save.isPending ? "Saving…" : lesson ? "Save" : "Create lesson"}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
