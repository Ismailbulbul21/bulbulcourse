// create-payment — user JWT → create pending purchase → WaafiPay API_PURCHASE
// (direct EVC Plus / ZAAD / Sahal mobile-money charge via USSD push; WaafiPay
// routes by MSISDN) → mark purchase completed/failed SERVER-SIDE. The client
// can never fake a payment.
import { createClient } from "npm:@supabase/supabase-js@2";
import { sifaloAuth, startSifalo, type SifaloPayment } from "../_shared/sifalo.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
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

/** Normalize a Somali mobile number to 252XXXXXXXXX. */
function cleanPhone(input: string): string {
  let phone = String(input).replace(/\D/g, "");
  if (!phone.startsWith("252")) {
    if (phone.startsWith("0")) phone = "252" + phone.substring(1);
    else if (phone.length <= 9) phone = "252" + phone;
  }
  return phone;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail(405, "method_not_allowed", "Method not allowed");

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return fail(401, "unauthorized", "Missing authorization header");

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    const {
      data: { user },
      error: userError,
    } = await admin.auth.getUser(jwt);
    if (userError || !user) {
      return fail(401, "unauthorized", "Authentication failed. Please log in again.");
    }

    const body = await req.json().catch(() => null);
    const courseId = body?.course_id;
    const paymentChannel = body?.payment_channel;
    const phoneNumber = body?.phone_number;

    if (!courseId || !paymentChannel || (!phoneNumber && paymentChannel !== "CARD")) {
      return fail(
        400,
        "invalid_request",
        "course_id, payment_channel and phone_number are required."
      );
    }
    if (!["EVC", "ZAAD", "SAHAL", "EDAHAB", "CARD"].includes(paymentChannel)) {
      return fail(
        400,
        "invalid_channel",
        "Invalid payment channel. Use EVC, ZAAD, SAHAL, EDAHAB or CARD."
      );
    }

    // Price ALWAYS comes from the database, never from the client.
    const { data: course } = await admin
      .from("courses")
      .select("id, title, price, currency, status, deleted_at")
      .eq("id", courseId)
      .maybeSingle();
    const { data: buyerProfile } = await admin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    // Drafts are payable by the admin only, so a real test charge never needs a public listing.
    const canBuyStatus =
      course?.status === "published" ||
      (course?.status === "draft" && buyerProfile?.role === "admin");
    if (!course || !canBuyStatus || course.deleted_at) {
      return fail(404, "not_found", "This course is not available for purchase.");
    }

    const { data: existing } = await admin
      .from("purchases")
      .select("id")
      .eq("user_id", user.id)
      .eq("course_id", courseId)
      .eq("status", "completed")
      .limit(1)
      .maybeSingle();
    if (existing) {
      return fail(409, "already_purchased", "You already own this course.");
    }

    const amount = Number(course.price);
    const phone = phoneNumber ? cleanPhone(phoneNumber) : null;

    // ── Free course: enroll instantly, no payment provider involved ──
    if (amount <= 0) {
      const { data: freePurchase, error: freeError } = await admin
        .from("purchases")
        .insert({
          user_id: user.id,
          course_id: courseId,
          amount: 0,
          currency: course.currency ?? "USD",
          status: "completed",
          payment_channel: paymentChannel,
          payment_reference: `FREE-${Date.now()}`,
          phone_number: phone,
        })
        .select("id, payment_reference")
        .single();
      if (freeError) {
        console.error("Free enroll insert error:", freeError);
        return fail(500, "db_error", "Could not enroll you. Please try again.");
      }
      return ok({
        purchase_id: freePurchase.id,
        reference: freePurchase.payment_reference,
        message: "Enrolled for free. Happy learning!",
      });
    }

    // ── eDahab and Card go through Sifalo Pay ──
    if (paymentChannel === "EDAHAB" || paymentChannel === "CARD") {
      const auth = sifaloAuth();
      if (!auth) {
        console.error("Missing Sifalo credentials (SIFALO_API_USER / SIFALO_API_KEY)");
        return fail(500, "config_error", "Habkan lacag bixinta hadda ma shaqaynayo. Fadlan dooro EVC, ZAAD ama Sahal.");
      }
      if (paymentChannel === "EDAHAB" && !/^252[0-9]{8,9}$/.test(phone ?? "")) {
        return fail(400, "invalid_phone", "Lambarka eDahab si sax ah u qor (tusaale 62xxxxxxx).");
      }
      const { data: sp, error: spErr } = await admin
        .from("purchases")
        .insert({
          user_id: user.id,
          course_id: courseId,
          amount,
          currency: course.currency ?? "USD",
          status: "pending",
          payment_channel: paymentChannel,
          phone_number: phone,
        })
        .select("id")
        .single();
      if (spErr || !sp) {
        console.error("Purchase insert error:", spErr);
        return fail(500, "db_error", "Could not start the payment. Please try again.");
      }
      const { data: pay, error: payErr } = await admin
        .from("sifalo_payments")
        .insert({
          kind: "course",
          user_id: user.id,
          course_id: courseId,
          purchase_id: sp.id,
          gateway: paymentChannel === "CARD" ? "checkout" : "edahab",
          amount,
          currency: course.currency ?? "USD",
          phone,
        })
        .select("*")
        .single();
      if (payErr || !pay) {
        console.error("sifalo_payments insert error:", payErr);
        return fail(500, "db_error", "Could not start the payment. Please try again.");
      }
      const r = await startSifalo(admin, pay as SifaloPayment, auth);
      if (r.status === "failed") return fail(402, "payment_declined", r.message);
      if (r.status === "paid") {
        return ok({
          status: "paid",
          purchase_id: sp.id,
          reference: r.reference,
          message: "Payment successful! The course is now unlocked.",
        });
      }
      return ok({ ...r, purchase_id: sp.id });
    }

    // ── Paid course: WaafiPay credentials (support both naming conventions) ──
    const merchantUid =
      Deno.env.get("WAAFI_MERCHANT_UID") ?? Deno.env.get("WAAFIPAY_MERCHANT_UID");
    const apiUserId =
      Deno.env.get("WAAFI_API_USER_ID") ?? Deno.env.get("WAAFIPAY_API_USER_ID");
    const apiKey = Deno.env.get("WAAFI_API_KEY") ?? Deno.env.get("WAAFIPAY_API_KEY");

    if (!merchantUid || !apiUserId || !apiKey) {
      console.error("Missing WaafiPay credentials:", {
        hasMerchantUid: !!merchantUid,
        hasApiUserId: !!apiUserId,
        hasApiKey: !!apiKey,
      });
      return fail(
        500,
        "config_error",
        "Payments are not configured yet. Set the WAAFI_* secrets and try again."
      );
    }

    // 1. Create the pending purchase (server-side only — clients have no
    //    insert policy on purchases).
    const { data: purchase, error: purchaseError } = await admin
      .from("purchases")
      .insert({
        user_id: user.id,
        course_id: courseId,
        amount,
        currency: course.currency ?? "USD",
        status: "pending",
        payment_channel: paymentChannel,
        phone_number: phone,
      })
      .select("id")
      .single();
    if (purchaseError || !purchase) {
      console.error("Purchase insert error:", purchaseError);
      return fail(500, "db_error", "Could not start the payment. Please try again.");
    }

    const referenceId = `CRS-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

    // 2. Charge the wallet: API_PURCHASE = direct charge with USSD push
    //    (HPP_PURCHASE is for hosted payment pages and needs hppKey — wrong here).
    const waafiPayload = {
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
        payerInfo: {
          accountNo: phone,
          accountType: "MSISDN",
        },
        transactionInfo: {
          referenceId,
          invoiceId: referenceId,
          amount,
          currency: course.currency ?? "USD",
          description: `BulbulCourses: ${String(course.title).slice(0, 80)}`,
        },
      },
    };

    console.log("Calling WaafiPay:", { purchase: purchase.id, referenceId, amount });

    const waafiResponse = await fetch("https://api.waafipay.net/asm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(waafiPayload),
    });
    const waafiResult = await waafiResponse.json().catch(() => null);
    console.log("WaafiPay response:", JSON.stringify(waafiResult));

    const state = waafiResult?.params?.state;
    const isSuccess = state === "APPROVED" || waafiResult?.responseCode === "2001";

    if (isSuccess) {
      const transactionId =
        waafiResult?.params?.transactionId ??
        waafiResult?.params?.referenceId ??
        referenceId;

      const { error: updateError } = await admin
        .from("purchases")
        .update({ status: "completed", payment_reference: String(transactionId) })
        .eq("id", purchase.id);

      if (updateError) {
        console.error("CRITICAL: paid but purchase update failed:", updateError);
        return fail(
          500,
          "activation_failed",
          `Payment succeeded but unlocking failed. Contact support with reference: ${transactionId}`
        );
      }

      return ok({
        status: "paid",
        purchase_id: purchase.id,
        reference: String(transactionId),
        message: "Payment successful! The course is now unlocked.",
      });
    }

    // Payment declined / cancelled / timed out on the phone.
    const declineMsg =
      waafiResult?.params?.description ??
      waafiResult?.responseMsg ??
      "The payment was declined by the provider.";

    const lowBalance = /haraag|kuguma filna|insufficient|not enough/i.test(String(declineMsg));
    const failureCode = lowBalance
      ? "insufficient_balance"
      : String(waafiResult?.responseCode ?? "unknown");

    await admin
      .from("purchases")
      .update({
        status: "failed",
        payment_reference: referenceId,
        failure_code: failureCode,
        // Provider text can quote the customer's wallet balance, so digits are removed.
        failure_reason: String(declineMsg).replace(/\d+([.,]\d+)?/g, "#").slice(0, 300),
      })
      .eq("id", purchase.id);

    console.error("Payment declined:", failureCode);

    if (lowBalance) {
      return fail(
        402,
        "insufficient_balance",
        `Haraaga xisaabtaadu kuma filna koorsadan ($${amount}). Fadlan lacag ku shubo, kadibna mar kale isku day.`
      );
    }
    if (/reject|cancel|time.?out|expired/i.test(String(declineMsg))) {
      return fail(
        402,
        "not_approved",
        "Codsiga lacagta lagama ansixin taleefankaaga, lacagna lagaama jarin. Mar kale isku day, oo ansixi codsiga marka uu kuu soo baxo."
      );
    }
    return fail(
      402,
      "payment_declined",
      `Lacag bixintu way fashilantay: ${declineMsg}. Fadlan hubi lambarkaaga, kadibna mar kale isku day.`
    );
  } catch (e) {
    console.error("create-payment error:", e);
    return fail(500, "internal", "An unexpected error occurred. Please try again.");
  }
});
