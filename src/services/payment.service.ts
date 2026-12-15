import { invokeFunction } from "../lib/functions";
import type { PaymentChannel } from "../types/db";

/**
 * paid: done. redirect: send the browser to Sifalo's card page.
 * pending: eDahab PIN not answered yet; keep asking with waitForSifalo.
 */
export type PaymentResult =
  | { status: "paid"; purchase_id: string; reference: string; message: string }
  | { status: "redirect"; purchase_id: string; order_id: string; checkout_url: string }
  | { status: "pending"; purchase_id: string; order_id: string };

export interface SifaloStatus {
  status: "paid" | "pending" | "failed";
  kind: "course" | "live";
  course_id: string | null;
  class_id: string | null;
  gateway: "edahab" | "checkout";
  message: string | null;
}

export const PaymentService = {
  /**
   * Charge the user's mobile wallet via the create-payment edge function.
   * The server creates a pending purchase, calls WaafiPay (API_PURCHASE) and
   * marks the purchase completed/failed — the client can never fake payment.
   * NOTE: the USSD confirmation can take a while; the promise resolves when
   * the user approves or rejects the charge on their phone.
   */
  createPayment(
    courseId: string,
    channel: PaymentChannel,
    phoneNumber: string
  ): Promise<PaymentResult> {
    return invokeFunction<PaymentResult>("create-payment", {
      course_id: courseId,
      payment_channel: channel,
      phone_number: phoneNumber,
    });
  },

  /** Ask the server (which asks Sifalo) where a Sifalo payment stands. */
  verifySifalo(orderId: string, sid?: string | null): Promise<SifaloStatus> {
    return invokeFunction<SifaloStatus>("sifalo-verify", { order_id: orderId, sid: sid ?? undefined });
  },

  /** Keep asking every 5 seconds, for up to about 3 minutes, until paid or failed. */
  async waitForSifalo(orderId: string, sid?: string | null): Promise<SifaloStatus> {
    let last: SifaloStatus | null = null;
    for (let i = 0; i < 36; i++) {
      last = await PaymentService.verifySifalo(orderId, sid);
      if (last.status !== "pending") return last;
      await new Promise((r) => setTimeout(r, 5000));
    }
    return last!;
  },
};
