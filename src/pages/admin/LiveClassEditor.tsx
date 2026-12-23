import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LiveService, type LiveClassInput } from "../../services/live.service";
import Spinner from "../../components/Spinner";
import ErrorMessage from "../../components/ErrorMessage";
import {
  DAY_NAMES,
  LEVEL_LABEL,
  STATUS_LABEL,
  TIME_LABEL,
  WEEK_ORDER,
  whatsappChatUrl,
} from "../../lib/live";
import type {
  LiveCategory,
  LiveClass,
  LiveRegistration,
  LiveRegistrationStatus,
} from "../../types/db";

const EMPTY: LiveClassInput = {
  category: "mobile",
  title: "",
  description: "",
  start_date: null,
  class_days: [],
  start_time: null,
  duration_minutes: 90,
  weeks: null,
  seats: 20,
  price: null,
  currency: "USD",
  is_published: false,
  registration_open: true,
  sort_order: 0,
};

function toInput(c: LiveClass): LiveClassInput {
  const { id: _id, created_at: _c, updated_at: _u, ...rest } = c;
  return rest;
}

export default function LiveClassEditor() {
  const { classId } = useParams();
  const isNew = !classId || classId === "new";

  const classQuery = useQuery({
    queryKey: ["admin-live-class", classId],
    queryFn: () => LiveService.get(classId!),
    enabled: !isNew,
  });

  if (!isNew && classQuery.isPending) return <Spinner label="Loading class…" />;
  if (!isNew && classQuery.isError) {
    return <ErrorMessage error={classQuery.error} onRetry={() => classQuery.refetch()} />;
  }

  return (
    <div className="page">
      <p>
        <Link to="/admin/live">← Macallin Gaar ah</Link>
      </p>
      <div className="admin-hero">
        <div>
          <p className="wizard-step">Live class</p>
          <h1>{isNew ? "New live class" : classQuery.data!.title}</h1>
        </div>
        {!isNew && classQuery.data!.is_published && (
          <Link to="/live" className="btn btn-secondary">
            View public page
          </Link>
        )}
      </div>

      <ClassForm
        key={classQuery.data?.id ?? "new"}
        classId={isNew ? null : classId!}
        initial={isNew ? EMPTY : toInput(classQuery.data!)}
      />

      {!isNew && <MeetLinkBox classId={classId!} />}
      {!isNew && <Registrations cls={classQuery.data!} />}
    </div>
  );
}

function ClassForm({ classId, initial }: { classId: string | null; initial: LiveClassInput }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [v, setV] = useState<LiveClassInput>(initial);
  const [saved, setSaved] = useState(false);


  function set<K extends keyof LiveClassInput>(key: K, value: LiveClassInput[K]) {
    setV((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  }

  function toggleDay(d: number) {
    set(
      "class_days",
      v.class_days.includes(d) ? v.class_days.filter((x) => x !== d) : [...v.class_days, d].sort()
    );
  }

  const save = useMutation({
    mutationFn: async () => {
      const payload: LiveClassInput = {
        ...v,
        title: v.title.trim(),
        description: v.description.trim(),
        start_date: v.start_date || null,
        start_time: v.start_time || null,
      };
      const row = classId ? await LiveService.update(classId, payload) : await LiveService.create(payload);
      if (classId && Number(row.price ?? 0) !== Number(payload.price ?? 0)) {
        throw new Error(`Not saved: the price is still ${row.price ?? "empty"}. Please try again.`);
      }
      return row;
    },
    onSuccess: (row) => {
      const id = row.id;
      // Show exactly what the database now has.
      setV(toInput(row));
      queryClient.setQueryData(["admin-live-class", id], row);
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: ["admin-live-classes"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-live-class", id] });
      void queryClient.invalidateQueries({ queryKey: ["live-classes"] });
      void queryClient.invalidateQueries({ queryKey: ["live-seats"] });
      if (!classId) navigate(`/admin/live/${id}`, { replace: true });
    },
  });

  const remove = useMutation({
    mutationFn: () => LiveService.remove(classId!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-live-classes"] });
      void queryClient.invalidateQueries({ queryKey: ["live-classes"] });
      navigate("/admin/live");
    },
  });

  const titleOk = v.title.trim().length >= 2;

  return (
    <form
      className="form-card card"
      onSubmit={(e) => {
        e.preventDefault();
        if (titleOk) save.mutate();
      }}
      noValidate
    >
      <div className="form-row">
        <label>
          Category
          <select value={v.category} onChange={(e) => set("category", e.target.value as LiveCategory)}>
            <option value="mobile">Mobile App</option>
            <option value="web">Website</option>
          </select>
        </label>
        <label>
          Seats
          <input
            type="number"
            min={1}
            max={500}
            value={v.seats}
            onChange={(e) => set("seats", Math.max(1, Number(e.target.value) || 1))}
          />
        </label>
      </div>

      <label>
        Price (USD) <span className="bi-en">(whole class, paid online; leave empty for a free class)</span>
        <input
          type="number"
          min={0}
          step="0.01"
          placeholder="50"
          value={v.price ?? ""}
          onChange={(e) => set("price", e.target.value === "" ? null : Math.max(0, Number(e.target.value)))}
        />
      </label>

      <label>
        Title
        <input
          type="text"
          maxLength={120}
          placeholder="e.g. Dhis Mobile App adigoo isticmaalaya AI"
          value={v.title}
          onChange={(e) => set("title", e.target.value)}
        />
        {!titleOk && v.title !== "" && <span className="field-error">At least 2 characters.</span>}
      </label>

      <label>
        What students will learn <span className="bi-en">(one point per line: each line becomes a ✓ bullet on the page)</span>
        <textarea
          rows={6}
          maxLength={2000}
          placeholder={"Sida loo dhiso app adigoo isticmaalaya AI\nSida app-ka loogu daro Google Play\n…"}
          value={v.description}
          onChange={(e) => set("description", e.target.value)}
        />
      </label>

      <div className="form-row">
        <label>
          Start date <span className="bi-en">(leave empty if not decided)</span>
          <input
            type="date"
            value={v.start_date ?? ""}
            onChange={(e) => set("start_date", e.target.value || null)}
          />
        </label>
        <label>
          Number of weeks <span className="bi-en">(optional)</span>
          <input
            type="number"
            min={1}
            max={52}
            value={v.weeks ?? ""}
            onChange={(e) => set("weeks", e.target.value ? Number(e.target.value) : null)}
          />
        </label>
      </div>

      <fieldset className="lva-days">
        <legend>Class days</legend>
        {WEEK_ORDER.map((d) => (
          <label key={d} className={`lva-day ${v.class_days.includes(d) ? "lva-day-on" : ""}`}>
            <input type="checkbox" checked={v.class_days.includes(d)} onChange={() => toggleDay(d)} />
            {DAY_NAMES[d]}
          </label>
        ))}
      </fieldset>

      <div className="form-row">
        <label>
          Start time <span className="bi-en">(Somalia time)</span>
          <input
            type="time"
            value={v.start_time?.slice(0, 5) ?? ""}
            onChange={(e) => set("start_time", e.target.value || null)}
          />
        </label>
        <label>
          Each class lasts (minutes)
          <input
            type="number"
            min={15}
            max={300}
            step={15}
            value={v.duration_minutes}
            onChange={(e) =>
              set("duration_minutes", Math.min(300, Math.max(15, Number(e.target.value) || 90)))
            }
          />
        </label>
      </div>

      <label className="lva-check">
        <input
          type="checkbox"
          checked={v.is_published}
          onChange={(e) => set("is_published", e.target.checked)}
        />
        Published <span className="bi-en">(show on the Macallin Gaar ah page)</span>
      </label>
      <label className="lva-check">
        <input
          type="checkbox"
          checked={v.registration_open}
          onChange={(e) => set("registration_open", e.target.checked)}
        />
        Registration open <span className="bi-en">(untick to stop new sign-ups)</span>
      </label>

      {save.isError && <div className="error-box">{(save.error as Error).message}</div>}
      {saved && (
        <div className="success-box">
          Saved. Price now: {v.price != null && v.price > 0 ? `$${v.price}` : "free"}, {v.seats} seats.
        </div>
      )}

      <div className="lva-form-actions">
        <button type="submit" className="btn btn-primary" disabled={!titleOk || save.isPending}>
          {save.isPending ? "Saving…" : classId ? "Save changes" : "Create class"}
        </button>
        {classId && (
          <button
            type="button"
            className="btn btn-danger"
            disabled={remove.isPending}
            onClick={() => {
              if (
                window.confirm(
                  "Delete this class and ALL its registrations? This cannot be undone. To just hide it, untick Published instead."
                )
              ) {
                remove.mutate();
              }
            }}
          >
            🗑 Delete class
          </button>
        )}
      </div>
      {remove.isError && <div className="error-box">{(remove.error as Error).message}</div>}
    </form>
  );
}

type Filter = "all" | "seated" | "waiting" | "cancelled";

function Registrations({ cls }: { cls: LiveClass }) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [copied, setCopied] = useState(false);

  const regsQuery = useQuery({
    queryKey: ["admin-live-registrations", cls.id],
    queryFn: () => LiveService.registrations(cls.id),
  });

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["admin-live-registrations"] });
    void queryClient.invalidateQueries({ queryKey: ["live-seats"] });
  }

  const update = useMutation({
    mutationFn: (args: {
      id: string;
      patch: Partial<Pick<LiveRegistration, "status" | "on_waitlist" | "admin_note">>;
    }) => LiveService.updateRegistration(args.id, args.patch),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) => LiveService.removeRegistration(id),
    onSuccess: refresh,
  });

  if (regsQuery.isPending) return <Spinner label="Loading registrations…" />;
  if (regsQuery.isError) {
    return <ErrorMessage error={regsQuery.error} onRetry={() => regsQuery.refetch()} />;
  }

  const all = regsQuery.data;
  const active = all.filter((r) => r.status !== "cancelled");
  const seated = active.filter((r) => !r.on_waitlist);
  const waiting = active.filter((r) => r.on_waitlist);
  const paid = active.filter((r) => r.status === "paid");
  const shown =
    filter === "seated"
      ? seated
      : filter === "waiting"
        ? waiting
        : filter === "cancelled"
          ? all.filter((r) => r.status === "cancelled")
          : all;

  async function copyNumbers() {
    const numbers = shown.filter((r) => r.status !== "cancelled" && r.phone).map((r) => `+${r.phone}`);
    await navigator.clipboard.writeText(numbers.join("\n"));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="lva-regs">
      <h2>Registrations</h2>
      <div className="stat-row">
        <div className="stat-card">
          <span className="stat-num">
            {seated.length}/{cls.seats}
          </span>
          <span className="stat-label">Seats taken</span>
        </div>
        <div className="stat-card">
          <span className="stat-num">{waiting.length}</span>
          <span className="stat-label">Waiting list</span>
        </div>
        <div className="stat-card">
          <span className="stat-num">{paid.length}</span>
          <span className="stat-label">Paid</span>
        </div>
      </div>

      <div className="lva-toolbar">
        <div className="category-chips">
          {(
            [
              ["all", `All (${all.length})`],
              ["seated", `Seats (${seated.length})`],
              ["waiting", `Waiting (${waiting.length})`],
              ["cancelled", "Cancelled"],
            ] as [Filter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`chip ${filter === key ? "chip-active" : ""}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {shown.length > 0 && filter !== "cancelled" && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={copyNumbers}>
            {copied ? "Copied ✓" : "📋 Copy these numbers"}
          </button>
        )}
      </div>

      {update.isError && <div className="error-box">{(update.error as Error).message}</div>}

      {shown.length === 0 ? (
        <div className="empty-state">
          <p>
            {all.length === 0
              ? cls.is_published
                ? "No one has registered yet."
                : "No one has registered yet. Tick Published above so people can see this class."
              : "No one in this list."}
          </p>
        </div>
      ) : (
        <div className="lva-reg-list">
          {shown.map((r) => (
            <RegistrationRow
              key={r.id}
              r={r}
              busy={update.isPending || remove.isPending}
              onPatch={(patch) => update.mutate({ id: r.id, patch })}
              onDelete={() => {
                if (window.confirm(`Delete ${r.name}'s registration? This cannot be undone.`)) {
                  remove.mutate(r.id);
                }
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function RegistrationRow({
  r,
  busy,
  onPatch,
  onDelete,
}: {
  r: LiveRegistration;
  busy: boolean;
  onPatch: (patch: Partial<Pick<LiveRegistration, "status" | "on_waitlist" | "admin_note">>) => void;
  onDelete: () => void;
}) {
  const [note, setNote] = useState(r.admin_note);
  useEffect(() => setNote(r.admin_note), [r.admin_note]);

  return (
    <div className={`card lva-reg ${r.status === "cancelled" ? "lva-reg-cancelled" : ""}`}>
      <div className="lva-reg-head">
        <div>
          <b>{r.name}</b>
          <span className="muted">
            {" "}
            · {r.city || "—"} · {new Date(r.created_at).toLocaleDateString()}
          </span>
        </div>
        <span className={`badge ${r.on_waitlist ? "badge-preview" : "badge-published"}`}>
          {r.on_waitlist ? "waiting list" : "seat"}
        </span>
      </div>
      <p className="lva-reg-info">
        {r.level ? `${LEVEL_LABEL[r.level]} · ` : ""}Prefers: {TIME_LABEL[r.preferred_time]}
      </p>
      {r.amount != null && (
        <p className="lva-reg-info">
          {r.status === "pending" ? "⏳ Payment waiting on phone" : "💳 Paid online"}: ${Number(r.amount).toFixed(2)}
          {r.payment_channel ? ` · ${r.payment_channel}` : ""}
          {r.payment_reference ? ` · ref ${r.payment_reference}` : ""}
        </p>
      )}
      <div className="lva-reg-actions">
        {r.phone ? (
          <a
            className="btn btn-sm lva-wa"
            href={whatsappChatUrl(r.phone)}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp +{r.phone}
          </a>
        ) : (
          <span className="muted">💳 Card · no phone</span>
        )}
        <select
          className="lva-status"
          value={r.status}
          disabled={busy}
          onChange={(e) => onPatch({ status: e.target.value as LiveRegistrationStatus })}
        >
          {(Object.keys(STATUS_LABEL) as LiveRegistrationStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]} ({s})
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={busy}
          onClick={() => onPatch({ on_waitlist: !r.on_waitlist })}
        >
          {r.on_waitlist ? "Give a seat" : "Move to waiting list"}
        </button>
        <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={onDelete}>
          🗑
        </button>
      </div>
      <input
        type="text"
        className="lva-note"
        placeholder="Note (only you see this)"
        maxLength={1000}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => {
          if (note !== r.admin_note) onPatch({ admin_note: note });
        }}
      />
    </div>
  );
}

/** Google Meet link: shown only to students who have a seat. */
function MeetLinkBox({ classId }: { classId: string }) {
  const queryClient = useQueryClient();
  const linkQuery = useQuery({
    queryKey: ["admin-live-meet", classId],
    queryFn: () => LiveService.meetLink(classId),
  });
  const [link, setLink] = useState<string | null>(null);
  const value = link ?? linkQuery.data ?? "";
  const save = useMutation({
    mutationFn: () => LiveService.setMeetLink(classId, value),
    onSuccess: () => {
      setLink(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-live-meet", classId] });
    },
  });
  const valid = value.trim() === "" || /^https:\/\/\S+$/.test(value.trim());

  return (
    <section className="card lva-meet">
      <h2>Google Meet link</h2>
      <p className="muted">Only students with a seat (paid, or a free class) see it, on the class page and their Dashboard.</p>
      <div className="lva-meet-row">
        <input
          type="url"
          placeholder="https://meet.google.com/abc-defg-hij"
          value={value}
          disabled={linkQuery.isPending}
          onChange={(e) => setLink(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-primary"
          disabled={!valid || link === null || save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? "Saving…" : link === null && linkQuery.data ? "Saved ✓" : "Save link"}
        </button>
      </div>
      {!valid && <div className="error-box">The link must start with https://</div>}
      {save.isError && <div className="error-box">{(save.error as Error).message}</div>}
    </section>
  );
}
