// sifalo-webhook — Sifalo tells us about a BulbulCourses payment. The address
// is sent with each payment (webhook_url), so only our own payments come here
// and the account-wide portal webhook stays free for your other apps.
//
// These per-payment messages are not signed, so the message itself is never
// trusted: the server asks Sifalo directly (verify.php, inside settle) and
// unlocks only when Sifalo confirms the payment and the amount.
// This is the backup for a student who paid and closed the browser.
//
// If a signing secret is ever set (SIFALO_WEBHOOK_SECRET, from a portal
// webhook), signed deliveries are also checked: a bad signature is refused.
import { createClient } from "npm:@supabase/supabase-js@2";
import { settle, type SifaloPayment } from "../_shared/sifalo.ts";

const text = (status: number, body: string) => new Response(body, { status });

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function signatureOk(req: Request, raw: string): Promise<boolean> {
  const secret = Deno.env.get("SIFALO_WEBHOOK_SECRET");
  const sigHeader = req.headers.get("X-Sifalo-Signature");
  // Per-payment deliveries carry no signature: fine, settle() re-checks with Sifalo.
  if (!sigHeader) return true;
  if (!secret || secret.startsWith("http")) return true; // no real signing secret set
  const ts = req.headers.get("X-Sifalo-Timestamp") ?? "";
  if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${raw}`)));
  return sameText(expected, sigHeader.replace(/^v1=/, "").toLowerCase());
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return text(405, "Method not allowed");

  const raw = await req.text();
  if (!(await signatureOk(req, raw))) return text(401, "Bad signature");

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(raw);
  } catch {
    return text(400, "Bad JSON");
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const eventId = String(event.event_id ?? req.headers.get("X-Sifalo-Delivery-Id") ?? "");
  if (eventId) {
    const { data: seen } = await admin.from("sifalo_webhook_events").select("event_id").eq("event_id", eventId).maybeSingle();
    if (seen) return text(200, "OK");
  }

  const orderId = String(event.order_id ?? "");
  console.log("Sifalo webhook:", eventId, orderId, event.status, event.code);
  // Anything that is not one of our orders is just acknowledged.
  if (/^[0-9a-f-]{36}$/i.test(orderId)) {
    const { data: pay } = await admin.from("sifalo_payments").select("*").eq("id", orderId).maybeSingle();
    if (pay) {
      const result = await settle(admin, pay as SifaloPayment, (event.sid as string) ?? null);
      // Sifalo says success but verify does not agree yet: ask Sifalo to send it again later.
      if (result === "pending" && String(event.status).toLowerCase() === "success") {
        return text(500, "Retry later");
      }
    }
  }

  if (eventId) await admin.from("sifalo_webhook_events").insert({ event_id: eventId });
  return text(200, "OK");
});
