// pay-live-class — logged-in student pays for a live class seat.
// user JWT → reserve_live_seat (holds the seat as 'pending', price from the
// database) → WaafiPay API_PURCHASE (USSD push to EVC Plus / ZAAD / Sahal)
// → mark the seat 'paid', or release it. All server-side: the client can
// never fake a payment or choose the price.
import { createClient } from "npm:@supabase/supabase-js@2";
import { sifaloAuth, startSifalo, type SifaloPayment } from "../_shared/sifalo.ts";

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
function ok<T>(data: T): Response {
  return json(200, { success: true, data, error: null });
}
function fail(status: number, code: string, message: string): Response {
  return json(status, { success: false, data: null, error: { code, message } });
}

/** Wallet number in WaafiPay's format, 252XXXXXXXXX. */
function walletPhone(input: string): string {
  let phone = String(input).replace(/\D/g, "");
  if (phone.startsWith("00")) phone = phone.substring(2);
  if (!phone.startsWith("252")) {
    if (phone.startsWith("0")) phone = "252" + phone.substring(1);
    else if (phone.length <= 9) phone = "252" + phone;
  }
  return phone;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail(405, "method_not_allowed", "Method not allowed");

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
  let registrationId: string | null = null;

  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(jwt);
    if (!user) return fail(401, "unauthorized", "Fadlan gal akoonkaaga marka hore.");

    const body = await req.json().catch(() => null);
    const classId = body?.class_id;
    const channel = body?.payment_channel;
    const wallet = body?.wallet_phone;
    // Card payers give no number: they type their card on Sifalo's page.
    if (!classId || (!wallet && channel !== "CARD") || !["EVC", "ZAAD", "SAHAL", "EDAHAB", "CARD"].includes(channel)) {
      return fail(400, "invalid_request", "Fadlan dooro habka lacag bixinta oo qor lambarkaaga.");
    }
    const walletNo = wallet ? walletPhone(wallet) : "";
    const viaSifalo = channel === "EDAHAB" || channel === "CARD";
    if (channel !== "CARD" && !/^252[0-9]{8,9}$/.test(walletNo)) {
      return fail(400, "invalid_phone", "Lambarka lacagta ka baxayso si sax ah u qor (tusaale 61xxxxxxx).");
    }

    const merchantUid = Deno.env.get("WAAFI_MERCHANT_UID") ?? Deno.env.get("WAAFIPAY_MERCHANT_UID");
    const apiUserId = Deno.env.get("WAAFI_API_USER_ID") ?? Deno.env.get("WAAFIPAY_API_USER_ID");
    const apiKey = Deno.env.get("WAAFI_API_KEY") ?? Deno.env.get("WAAFIPAY_API_KEY");
    const sifalo = sifaloAuth();
    if (viaSifalo && !sifalo) {
      console.error("Missing Sifalo credentials (SIFALO_API_USER / SIFALO_API_KEY)");
      return fail(500, "config_error", "Habkan lacag bixinta hadda ma shaqaynayo. Fadlan dooro EVC, ZAAD ama Sahal.");
    }
    if (!viaSifalo && (!merchantUid || !apiUserId || !apiKey)) {
      console.error("Missing WaafiPay credentials");
      return fail(500, "config_error", "Lacag bixintu hadda ma shaqaynayso. Fadlan mar dambe isku day.");
    }

    // 1. Hold the seat (checks the class, price, duplicates and seats left).
    const { data: seat, error: seatError } = await admin.rpc("reserve_live_seat", {
      p_user: user.id,
      p_class_id: classId,
      p_phone: String(body?.whatsapp ?? ""),
      p_level: body?.level ?? null,
      p_preferred_time: body?.preferred_time ?? null,
      p_channel: channel,
    });
    if (seatError) {
      if (seatError.message === "FULL") return ok({ status: "full" });
      return fail(409, "not_available", seatError.message);
    }
    const held = Array.isArray(seat) ? seat[0] : seat;
    registrationId = held.registration_id;
    const amount = Number(held.amount);
    const currency = held.currency ?? "USD";

    // 2a. eDahab / Card: Sifalo Pay.
    if (viaSifalo) {
      const { data: pay, error: payErr } = await admin
        .from("sifalo_payments")
        .insert({
          kind: "live",
          user_id: user.id,
          class_id: classId,
          registration_id: registrationId,
          gateway: channel === "CARD" ? "checkout" : "edahab",
          amount,
          currency,
          phone: walletNo || null,
          level: body?.level ?? null,
        })
        .select("*")
        .single();
      if (payErr || !pay) {
        console.error("sifalo_payments insert error:", payErr);
        await admin.from("live_registrations").delete().eq("id", registrationId).eq("status", "pending");
        return fail(500, "db_error", "Khalad ayaa dhacay. Fadlan wax yar kadib isku day.");
      }
      const r = await startSifalo(admin, pay as SifaloPayment, sifalo!);
      if (r.status === "failed") return fail(402, "payment_declined", r.message);
      return ok(r);
    }

    // 2. Charge the wallet.
    const referenceId = `LIVE-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    console.log("Calling WaafiPay:", { registrationId, referenceId, amount });
    const waafiResponse = await fetch("https://api.waafipay.net/asm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schemaVersion: "1.0",
        requestId: referenceId,
        timestamp: new Date().toISOString(),
        channelName: "WEB",
        serviceName: "API_PURCHASE",
        serviceParams: {
          merchantUid,
          apiUserId,
          apiKey,
          paymentMethod: "MWALLET_ACCOUNT",
          payerInfo: { accountNo: walletNo, accountType: "MSISDN" },
          transactionInfo: {
            referenceId,
            invoiceId: referenceId,
            amount,
            currency,
            description: `BulbulCourses live: ${String(held.title).slice(0, 70)}`,
          },
        },
      }),
    });
    const result = await waafiResponse.json().catch(() => null);
    console.log("WaafiPay response code:", result?.responseCode, result?.params?.state);

    const approved = result?.params?.state === "APPROVED" || result?.responseCode === "2001";
    if (approved) {
      const transactionId = String(
        result?.params?.transactionId ?? result?.params?.referenceId ?? referenceId
      );
      const { error: updateError } = await admin
        .from("live_registrations")
        .update({ status: "paid", payment_reference: transactionId })
        .eq("id", registrationId);
      if (updateError) {
        console.error("CRITICAL: paid but seat update failed:", registrationId, updateError);
        return fail(
          500,
          "activation_failed",
          `Lacagta waa la bixiyay laakiin kursiga lama xaqiijin. Fadlan nala soo xiriir, tixraac: ${transactionId}`
        );
      }
      return ok({ status: "paid", reference: transactionId });
    }

    // 3. Not approved: release the seat.
    await admin.from("live_registrations").delete().eq("id", registrationId).eq("status", "pending");
    const msg = String(result?.params?.description ?? result?.responseMsg ?? "");
    if (/haraag|kuguma filna|insufficient|not enough/i.test(msg)) {
      return fail(402, "insufficient_balance", `Haraaga xisaabtaadu kuma filna ($${amount}). Fadlan lacag ku shubo, kadibna mar kale isku day.`);
    }
    if (/reject|cancel|time.?out|expired/i.test(msg)) {
      return fail(402, "not_approved", "Codsiga lacagta lagama ansixin taleefankaaga, lacagna lagaama jarin. Mar kale isku day.");
    }
    return fail(402, "payment_declined", "Lacag bixintu way fashilantay. Fadlan hubi lambarkaaga, kadibna mar kale isku day.");
  } catch (e) {
    console.error("pay-live-class error:", e);
    // The charge may still be on its way, so a held seat is left to expire
    // after 10 minutes instead of being released here.
    return fail(500, "internal", "Khalad ayaa dhacay. Fadlan wax yar kadib isku day.");
  }
});
