// sifalo-verify — the logged-in student asks where their Sifalo payment
// stands: after coming back from the card page (with ?sid=) or while waiting
// for the eDahab PIN. The server asks Sifalo itself; the browser is never
// trusted to say "paid".
import { createClient } from "npm:@supabase/supabase-js@2";
import { settle, type SifaloPayment } from "../_shared/sifalo.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
const ok = <T>(data: T) => json(200, { success: true, data, error: null });
const fail = (status: number, code: string, message: string) =>
  json(status, { success: false, data: null, error: { code, message } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail(405, "method_not_allowed", "Method not allowed");

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(jwt);
    if (!user) return fail(401, "unauthorized", "Fadlan gal akoonkaaga marka hore.");

    const body = await req.json().catch(() => null);
    const orderId = String(body?.order_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(orderId)) return fail(400, "invalid_request", "Dalabka lama helin.");

    const { data: pay } = await admin
      .from("sifalo_payments")
      .select("*")
      .eq("id", orderId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!pay) return fail(404, "not_found", "Dalabka lama helin.");

    const status = await settle(admin, pay as SifaloPayment, body?.sid ?? null);
    const { data: fresh } = await admin
      .from("sifalo_payments")
      .select("failure_reason")
      .eq("id", orderId)
      .maybeSingle();
    return ok({
      status,
      kind: pay.kind,
      course_id: pay.course_id,
      class_id: pay.class_id,
      gateway: pay.gateway,
      message:
        status === "failed"
          ? "Lacag bixintu way fashilantay, lacagna lagaama jarin. Fadlan mar kale isku day."
          : null,
      reason: status === "failed" ? fresh?.failure_reason ?? null : null,
    });
  } catch (e) {
    console.error("sifalo-verify error:", e);
    return fail(500, "internal", "Khalad ayaa dhacay. Fadlan wax yar kadib isku day.");
  }
});
