// Sifalo Pay helpers shared by create-payment, pay-live-class, sifalo-verify
// and sifalo-webhook. Sifalo handles eDahab (PIN prompt on the phone) and
// cards (Sifalo's hosted page). EVC / ZAAD / SAHAL stay on WaafiPay.
// Docs: https://developer.sifalopay.com/docs/getting-started
// deno-lint-ignore-file no-explicit-any
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const GATEWAY = (Deno.env.get("SIFALO_GATEWAY_URL") ?? "https://api.sifalopay.com/gateway/").replace(/\/*$/, "/");
const CHECKOUT = (Deno.env.get("SIFALO_CHECKOUT_URL") ?? "https://pay.sifalo.com/checkout/").replace(/\/*$/, "/");
// Sent with each BulbulCourses payment, so Sifalo tells us only about our own
// payments and the account-wide portal webhook stays free for your other apps.
const WEBHOOK_URL = `${Deno.env.get("SUPABASE_URL")}/functions/v1/sifalo-webhook`;

export const SITE_URL = (Deno.env.get("SITE_URL") ?? "https://ismailbulbul.online").replace(/\/+$/, "");

export const SIFALO_CHANNELS = ["EDAHAB", "CARD"] as const;

/** One row of public.sifalo_payments. */
export interface SifaloPayment {
  id: string;
  kind: "course" | "live";
  user_id: string;
  course_id: string | null;
  purchase_id: string | null;
  class_id: string | null;
  registration_id: string | null;
  gateway: "edahab" | "checkout";
  amount: number;
  currency: string;
  phone: string | null;
  level: string | null;
  status: "pending" | "paid" | "failed";
  sid: string | null;
  failure_reason: string | null;
  created_at: string;
}

/** What Sifalo sends back from a charge, a checkout start or verify.php. */
export interface SifaloReply {
  code?: string | number;
  sid?: string;
  response?: string;
  status?: string;
  amount?: string | number;
  currency?: string;
  payment_type?: string;
  key?: string;
  token?: string;
  timedOut?: boolean;
}

/** HTTP Basic header from the server secrets, or null when they are missing. */
export function sifaloAuth(): string | null {
  const user = Deno.env.get("SIFALO_API_USER")?.trim();
  const key = Deno.env.get("SIFALO_API_KEY")?.trim();
  if (!user || !key) return null;
  return "Basic " + btoa(`${user}:${key}`);
}

async function post(url: string, body: unknown, auth: string | null, timeoutMs: number): Promise<SifaloReply> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (auth) headers.Authorization = auth;
    const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: ctrl.signal });
    const text = await res.text();
    try {
      return JSON.parse(text) as SifaloReply;
    } catch {
      console.error("Sifalo non-JSON reply:", res.status, text.slice(0, 200));
      return { code: "0", response: "Bad reply from Sifalo" };
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return { timedOut: true };
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const money = (n: number) => Number(n).toFixed(2);

/** A Sifalo sid as it may safely be stored and used in a filter, or null. */
export function cleanSid(v: unknown): string | null {
  const s = String(v ?? "").trim();
  return /^[A-Za-z0-9_-]{3,80}$/.test(s) ? s : null;
}

/** eDahab charge: the customer gets a PIN prompt. eDahab often takes about a minute. */
export function chargeEdahab(auth: string, p: { account: string; amount: number; currency: string; orderId: string }) {
  return post(
    GATEWAY,
    {
      account: p.account,
      gateway: "edahab",
      amount: money(p.amount),
      currency: p.currency,
      order_id: p.orderId,
      webhook_url: WEBHOOK_URL,
    },
    auth,
    90_000,
  );
}

/** Starts a hosted checkout (cards, USD only). Returns the page to send the customer to. */
export async function startCheckout(
  auth: string,
  p: { amount: number; orderId: string; returnUrl: string },
): Promise<{ url: string } | { error: string }> {
  const r = await post(
    GATEWAY,
    {
      amount: money(p.amount),
      gateway: "checkout",
      currency: "USD",
      return_url: p.returnUrl,
      order_id: p.orderId,
      webhook_url: WEBHOOK_URL,
    },
    auth,
    30_000,
  );
  if (r.key && r.token) {
    return { url: `${CHECKOUT}?key=${encodeURIComponent(r.key)}&token=${encodeURIComponent(r.token)}` };
  }
  console.error("Sifalo checkout start failed:", r.code, r.response, r.timedOut ? "timeout" : "");
  return { error: String(r.response ?? (r.timedOut ? "timeout" : "no key/token")) };
}

/** verify.php takes no Basic auth. Prefer sid: by order_id it gives only the latest payment. */
export function verifyPayment(by: { sid: string } | { order_id: string }) {
  return post(`${GATEWAY}verify.php`, by, null, 30_000);
}

export function replyStatus(r: SifaloReply): "paid" | "pending" | "failed" | "unknown" {
  const code = String(r.code ?? "");
  const status = String(r.status ?? "").toLowerCase();
  if (r.timedOut) return "unknown";
  if (code === "601" && (status === "" || status === "success")) return "paid";
  if (code === "603" || status === "pending") return "pending";
  if (["600", "604"].includes(code) || status === "failed") return "failed";
  return "unknown";
}

/** Paid only with code 601, status success, and at least the price in the same currency. */
export function coversPrice(r: SifaloReply, pay: SifaloPayment): boolean {
  if (String(r.code) !== "601" || String(r.status ?? "").toLowerCase() !== "success") return false;
  if (!(Number(r.amount) + 0.001 >= Number(pay.amount))) return false;
  if (r.currency && String(r.currency).toUpperCase() !== String(pay.currency).toUpperCase()) return false;
  return true;
}

/** Somali message for a failed or declined Sifalo payment. */
export function failMessage(r: SifaloReply, amount: number): string {
  if (String(r.code) === "604" || /insufficient|haraag|balance/i.test(String(r.response ?? ""))) {
    return `Haraaga xisaabtaadu kuma filna ($${amount}). Fadlan lacag ku shubo, kadibna mar kale isku day.`;
  }
  return "Lacag bixintu way fashilantay, lacagna lagaama jarin. Fadlan hubi lambarkaaga, kadibna mar kale isku day.";
}

/**
 * Give the student what they paid for. Safe to run more than once.
 * The sid is claimed first, so one Sifalo payment can never unlock two orders.
 */
export async function finalize(
  admin: SupabaseClient,
  pay: SifaloPayment,
  rawSid: string,
  paymentType?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sid = cleanSid(rawSid);
  if (!sid) {
    console.error("CRITICAL: paid reply without a usable sid", pay.id);
    return { ok: false, error: "bad_sid" };
  }
  const claim = await admin
    .from("sifalo_payments")
    .update({ sid, payment_type: paymentType ?? null, updated_at: new Date().toISOString() })
    .eq("id", pay.id)
    .or(`sid.is.null,sid.eq.${sid}`)
    .select("id");
  if (claim.error || !claim.data?.length) {
    console.error("CRITICAL: sid could not be claimed", pay.id, claim.error);
    return { ok: false, error: "sid_claim_failed" };
  }

  if (pay.kind === "course") {
    const { error } = await admin
      .from("purchases")
      .update({ status: "completed", payment_reference: sid, failure_code: null, failure_reason: null })
      .eq("id", pay.purchase_id!);
    // 23505: they already own the course through another purchase.
    if (error && error.code !== "23505") {
      console.error("CRITICAL: paid but purchase update failed", pay.id, error);
      return { ok: false, error: "purchase_update_failed" };
    }
  } else {
    const done = await admin
      .from("live_registrations")
      .update({ status: "paid", payment_reference: sid, on_waitlist: false })
      .eq("id", pay.registration_id!)
      .select("id");
    if (!done.data?.length) {
      // The held seat expired before the money arrived: give the seat back.
      const mine = await admin
        .from("live_registrations")
        .update({ status: "paid", payment_reference: sid, on_waitlist: false })
        .eq("class_id", pay.class_id!)
        .eq("user_id", pay.user_id)
        .select("id");
      if (!mine.data?.length) {
        const { data: prof } = await admin.from("profiles").select("full_name").eq("id", pay.user_id).maybeSingle();
        const { error } = await admin.from("live_registrations").insert({
          class_id: pay.class_id,
          user_id: pay.user_id,
          name: String(prof?.full_name || "Arday").slice(0, 80),
          phone: pay.phone,
          city: "",
          level: pay.level ?? "beginner",
          preferred_time: "any",
          on_waitlist: false,
          status: "paid",
          amount: pay.amount,
          currency: pay.currency,
          payment_channel: pay.gateway === "edahab" ? "EDAHAB" : "CARD",
          payment_reference: sid,
        });
        if (error) {
          console.error("CRITICAL: paid but seat could not be saved", pay.id, error);
          return { ok: false, error: "seat_update_failed" };
        }
      }
    }
  }

  await admin
    .from("sifalo_payments")
    .update({ status: "paid", updated_at: new Date().toISOString() })
    .eq("id", pay.id);
  return { ok: true };
}

/** Mark a Sifalo attempt as failed and undo what was held for it. */
export async function markFailed(admin: SupabaseClient, pay: SifaloPayment, reason: string) {
  const clean = reason.replace(/\d+([.,]\d+)?/g, "#").slice(0, 300);
  const now = new Date().toISOString();
  const upd = await admin
    .from("sifalo_payments")
    .update({ status: "failed", failure_reason: clean, updated_at: now })
    .eq("id", pay.id)
    .eq("status", "pending")
    .select("id");
  if (!upd.data?.length) return; // already paid or failed
  if (pay.kind === "course" && pay.purchase_id) {
    await admin
      .from("purchases")
      .update({ status: "failed", failure_code: "sifalo_failed", failure_reason: clean })
      .eq("id", pay.purchase_id)
      .eq("status", "pending");
  } else if (pay.registration_id) {
    await admin.from("live_registrations").delete().eq("id", pay.registration_id).eq("status", "pending");
  }
}

/** Ask Sifalo where a payment stands and act on the answer. */
export async function settle(
  admin: SupabaseClient,
  pay: SifaloPayment,
  hintSid?: string | null,
): Promise<"paid" | "pending" | "failed"> {
  if (pay.status !== "pending") return pay.status;
  const sid = cleanSid(hintSid) ?? cleanSid(pay.sid);
  const r = await verifyPayment(sid ? { sid } : { order_id: pay.id });
  const s = replyStatus(r);
  if (s === "paid") {
    if (!coversPrice(r, pay)) {
      console.error("Sifalo paid reply does not cover the order", pay.id, r.amount, r.currency);
      return "pending";
    }
    const f = await finalize(admin, pay, String(r.sid ?? sid ?? ""), r.payment_type);
    return f.ok ? "paid" : "pending";
  }
  if (s === "failed") {
    await markFailed(admin, pay, String(r.response ?? "failed"));
    return "failed";
  }
  return "pending";
}

export type StartResult =
  | { status: "paid"; reference: string }
  | { status: "pending"; order_id: string }
  | { status: "redirect"; order_id: string; checkout_url: string }
  | { status: "failed"; message: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Run a new Sifalo attempt. Card: returns the hosted page to send the
 * customer to. eDahab: charges the wallet and waits a little for the PIN;
 * if the customer is still deciding, the page keeps asking sifalo-verify.
 */
export async function startSifalo(admin: SupabaseClient, pay: SifaloPayment, auth: string): Promise<StartResult> {
  if (pay.gateway === "checkout") {
    const returnUrl = `${SITE_URL}/pay/return?order=${pay.id}`;
    const r = await startCheckout(auth, { amount: pay.amount, orderId: pay.id, returnUrl });
    if ("url" in r) return { status: "redirect", order_id: pay.id, checkout_url: r.url };
    await markFailed(admin, pay, r.error);
    return {
      status: "failed",
      message: "Bogga kaarka hadda lama furi karo. Fadlan mar kale isku day, ama dooro hab kale.",
    };
  }

  const r = await chargeEdahab(auth, { account: pay.phone!, amount: pay.amount, currency: pay.currency, orderId: pay.id });
  const code = String(r.code ?? "");
  console.log("Sifalo eDahab reply:", pay.id, code, r.timedOut ? "timeout" : "");
  if (code === "0" || code === "404") {
    console.error("Sifalo rejected the request (keys or fields):", code, r.response);
    await markFailed(admin, pay, `config ${code}`);
    return { status: "failed", message: "Lacag bixinta eDahab hadda ma shaqaynayso. Fadlan dooro hab kale." };
  }

  const sid = cleanSid(r.sid);
  if (sid) await admin.from("sifalo_payments").update({ sid }).eq("id", pay.id).is("sid", null);
  const withSid: SifaloPayment = { ...pay, sid };
  const s = replyStatus(r);

  if (s === "failed") {
    await markFailed(admin, pay, String(r.response ?? "failed"));
    return { status: "failed", message: failMessage(r, pay.amount) };
  }
  if (s === "paid" || (s === "pending" && sid)) {
    // Confirm with verify.php (the charge reply has no amount), waiting up to ~25s for the PIN.
    for (let i = 0; i < 6; i++) {
      const st = await settle(admin, withSid, sid);
      if (st === "paid") return { status: "paid", reference: sid ?? pay.id };
      if (st === "failed") return { status: "failed", message: failMessage({}, pay.amount) };
      await sleep(4_000);
    }
  }
  return { status: "pending", order_id: pay.id };
}
