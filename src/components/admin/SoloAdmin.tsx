import { useState } from "react";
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

/** Admin > Macallin Gaar ah: 1-on-1 prices and the students' requests. */
export default function SoloAdmin() {
  const plans = useQuery({ queryKey: ["solo-plans"], queryFn: () => SoloService.plans() });
  const requests = useQuery({ queryKey: ["admin-solo"], queryFn: () => SoloService.requests() });
  const regs = useQuery({ queryKey: ["admin-live-registrations"], queryFn: () => LiveService.registrations() });

  const failed = [plans, requests, regs].find((q) => q.isError);
  if (failed) return <ErrorMessage error={failed.error} onRetry={() => failed.refetch()} />;
  if (!plans.data || !requests.data || !regs.data) return <Spinner label="Loading 1-on-1…" />;

  const paidReg = (r: SoloRequestFull) =>
    regs.data.find((g) => g.class_id === r.class_id && g.status === "paid");
  // Waiting for an answer first, then the rest (newest first).
  const rows = [...requests.data].sort((a, b) => Number(b.status === "new") - Number(a.status === "new"));

  return (
    <section className="soa">
      <h2>Prices</h2>
      <p className="muted">{SOLO_DAYS} days a week, 1.5 hours a day. Students pick 1, 2 or 3 months (a month is 4 weeks) and pay the total once. They see a subject only when it is open.</p>
      <div className="soa-plans">
        {plans.data.map((p) => (
          <PlanCard key={p.category} plan={p} />
        ))}
      </div>

      <h3>Requests</h3>
      {rows.length === 0 ? (
        <p className="muted">No requests yet.</p>
      ) : (
        <div className="lva-reg-list">
          {rows.map((r) => (
            <RequestCard key={r.id} r={r} paid={paidReg(r)} />
          ))}
        </div>
      )}
    </section>
  );
}

function PlanCard({ plan }: { plan: SoloPlan }) {
  const queryClient = useQueryClient();
  const [price, setPrice] = useState(plan.price?.toString() ?? "");
  const value = Number(price);
  const valid = price.trim() !== "" && Number.isFinite(value) && value > 0;
  const save = useMutation({
    mutationFn: (is_open: boolean) =>
      SoloService.savePlan(plan.category, { price: valid ? value : null, is_open }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["solo-plans"] }),
  });

  return (
    <div className="card">
      <div className="lva-badges">
        <b>{CATEGORY_LABEL[plan.category]}</b>
        <span className={`badge ${plan.is_open ? "badge-published" : "badge-draft"}`}>{plan.is_open ? "open" : "closed"}</span>
      </div>
      <div className="soa-plan-row">
        <label htmlFor={`solo-${plan.category}`}>Price per month $</label>
        <input
          id={`solo-${plan.category}`}
          type="number"
          min="0.01"
          step="0.01"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </div>
      <div className="lva-reg-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!valid || save.isPending || value === plan.price}
          onClick={() => save.mutate(plan.is_open)}
        >
          Save price
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={(!plan.is_open && !valid) || save.isPending}
          onClick={() => save.mutate(!plan.is_open)}
        >
          {plan.is_open ? "Close" : "Open for students"}
        </button>
      </div>
      {save.error && <div className="error-box">{(save.error as Error).message}</div>}
    </div>
  );
}

function RequestCard({ r, paid }: { r: SoloRequestFull; paid: LiveRegistration | undefined }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin-solo"] });
  const [approving, setApproving] = useState(false);
  const [days, setDays] = useState<number[]>([]);
  const [time, setTime] = useState(DAY_PARTS.find((p) => p.value === r.day_part)?.first ?? "08:00");
  const [startDate, setStartDate] = useState("");
  const [meet, setMeet] = useState("");

  const approve = useMutation({
    mutationFn: () => SoloService.approve(r.id, { days, time, startDate, meetLink: meet }),
    onSuccess: refresh,
  });
  const decline = useMutation({ mutationFn: () => SoloService.close(r.id), onSuccess: refresh });
  const error = approve.error ?? decline.error;

  const finished = paid && soloFinished(r.live_classes);
  const label = finished
    ? "finished"
    : paid
      ? "paid"
      : { new: "new request", approved: "waiting for payment", declined: "declined", cancelled: "cancelled by student" }[r.status];
  const closed = !paid && (r.status === "declined" || r.status === "cancelled");

  return (
    <div className={`card lva-reg ${closed || finished ? "lva-reg-cancelled" : ""}`}>
      <div className="lva-reg-head">
        <div>
          <b>{r.name}</b>
          <p className="lva-reg-info">
            {CATEGORY_LABEL[r.category]} · {r.months} month{r.months > 1 ? "s" : ""} · {formatPrice(r.price, r.currency)}
            {r.class_days && r.start_time && ` · ${formatDays(r.class_days)} · ${formatTime(r.start_time)}`}
          </p>
        </div>
        <span className={`badge ${paid ? "badge-published" : r.status === "new" ? "badge-preview" : "badge-draft"}`}>{label}</span>
      </div>
      {r.live_classes?.start_date && <p className="lva-reg-info">Starts {formatDate(r.live_classes.start_date)}</p>}
      {r.day_part && (
        <p className="lva-reg-info">
          Wants: <b>{r.day_part}</b> · Computer: <b>{r.has_computer ? "yes" : "no"}</b> · Made an app or website before:{" "}
          <b>{r.coded === "some" ? "a little" : r.coded}</b>
          {r.ready_to_pay !== null && (
            <> · Ready to pay {formatPrice(r.price, r.currency)}: <b>{r.ready_to_pay ? "yes" : "not yet"}</b></>
          )}
        </p>
      )}
      {paid && (
        <p className="lva-reg-info">
          Paid {formatPrice(paid.amount ?? r.price, paid.currency ?? r.currency)} · {paid.payment_channel} · {paid.payment_reference}
        </p>
      )}

      <div className="lva-reg-actions">
        <a className="btn btn-sm lva-wa" href={whatsappChatUrl(r.phone)} target="_blank" rel="noreferrer">
          WhatsApp +{r.phone}
        </a>
        {r.status === "new" && !approving && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setApproving(true)}>Approve…</button>
        )}
        {!paid && (r.status === "new" || r.status === "approved") && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={decline.isPending}
            onClick={() => window.confirm(`Decline ${r.name}'s request?`) && decline.mutate()}
          >
            Decline
          </button>
        )}
      </div>

      {r.class_id && !closed && !finished && <MeetLink classId={r.class_id} />}

      {approving && r.status === "new" && (
        <form
          className="soa-approve"
          onSubmit={(e) => {
            e.preventDefault();
            approve.mutate();
          }}
        >
          <fieldset className="lva-days">
            <legend>Days ({days.length}/{SOLO_DAYS})</legend>
            {WEEK_ORDER.map((d) => (
              <label key={d} className={`lva-day ${days.includes(d) ? "lva-day-on" : ""}`}>
                <input
                  type="checkbox"
                  checked={days.includes(d)}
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
              Start date
              <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </label>
            <label>
              Google Meet link (can be added later)
              <input type="url" maxLength={300} placeholder="https://meet.google.com/…" value={meet} onChange={(e) => setMeet(e.target.value)} />
            </label>
          </div>
          <div className="lva-reg-actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={days.length !== SOLO_DAYS || !startDate || approve.isPending}>
              {approve.isPending ? "Saving…" : "Approve and let them pay"}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setApproving(false)}>Back</button>
          </div>
        </form>
      )}
      {error && <div className="error-box">{(error as Error).message}</div>}
    </div>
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
  return (
    <>
      <div className="lva-meet-row">
        <input
          type="url"
          aria-label="Google Meet link"
          maxLength={300}
          placeholder="Google Meet link"
          value={draft ?? query.data ?? ""}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="button" className="btn btn-secondary btn-sm" disabled={draft === null || save.isPending} onClick={() => save.mutate()}>
          Save link
        </button>
      </div>
      {(query.error ?? save.error) && <div className="error-box">{((query.error ?? save.error) as Error).message}</div>}
    </>
  );
}
