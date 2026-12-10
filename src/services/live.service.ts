import { supabase, queryTimeoutSignal, toError } from "../lib/supabase";
import { invokeFunction } from "../lib/functions";
import type {
  LiveClass,
  LiveLevel,
  LivePreferredTime,
  LiveRegistration,
  LiveRegistrationStatus,
  PaymentChannel,
} from "../types/db";

export type LiveClassInput = Omit<LiveClass, "id" | "created_at" | "updated_at">;

export interface RegistrationInput {
  /** WhatsApp number. */
  phone: string;
  level: LiveLevel;
  preferred_time: LivePreferredTime;
}

/** The logged-in student's place in a class; meet_link only once they have a seat. */
export interface MyLiveClass {
  class_id: string;
  on_waitlist: boolean;
  status: LiveRegistrationStatus;
  meet_link: string | null;
}

export const LiveService = {
  /** Published classes (row-level security hides the rest from visitors). */
  async listPublished(): Promise<LiveClass[]> {
    const { data, error } = await supabase
      .from("live_classes")
      .select("*")
      .eq("is_published", true)
      .order("sort_order")
      .order("start_date", { nullsFirst: false })
      .abortSignal(queryTimeoutSignal());
    if (error) throw toError(error);
    return (data ?? []) as LiveClass[];
  },

  /** Seats taken per published class. Counts only, never names or numbers. */
  async seatsTaken(): Promise<Record<string, number>> {
    const { data, error } = await supabase
      .rpc("live_class_seats")
      .abortSignal(queryTimeoutSignal());
    if (error) throw toError(error);
    return Object.fromEntries(
      ((data ?? []) as { class_id: string; taken: number }[]).map((r) => [r.class_id, r.taken])
    );
  },

  /** Returns "registered", or "waitlist" when the seats were already taken. */
  /** Free class or waiting list (logged-in students only). */
  async register(classId: string, input: RegistrationInput): Promise<"registered" | "waitlist"> {
    const { data, error } = await supabase.rpc("register_for_live_class", {
      p_class_id: classId,
      p_phone: input.phone,
      p_level: input.level,
      p_preferred_time: input.preferred_time,
    });
    if (error) throw toError(error);
    return data as "registered" | "waitlist";
  },

  /**
   * Paid class: the pay-live-class edge function holds the seat, charges
   * the wallet and confirms the seat. Resolves when the student approves or
   * rejects the charge on their phone; "full" means offer the waiting list.
   */
  pay(
    classId: string,
    input: RegistrationInput,
    channel: PaymentChannel,
    walletPhone: string
  ): Promise<{ status: "paid" | "full"; reference?: string }> {
    return invokeFunction("pay-live-class", {
      class_id: classId,
      whatsapp: input.phone,
      level: input.level,
      preferred_time: input.preferred_time,
      payment_channel: channel,
      wallet_phone: walletPhone,
    });
  },

  async myClasses(): Promise<MyLiveClass[]> {
    const { data, error } = await supabase.rpc("my_live_classes").abortSignal(queryTimeoutSignal());
    if (error) throw toError(error);
    return (data ?? []) as MyLiveClass[];
  },

  // ── Meet link (admin) ──
  async meetLink(classId: string): Promise<string> {
    const { data, error } = await supabase
      .from("live_class_links")
      .select("meet_link")
      .eq("class_id", classId)
      .maybeSingle();
    if (error) throw toError(error);
    return (data?.meet_link as string | undefined) ?? "";
  },
  async setMeetLink(classId: string, link: string): Promise<void> {
    const { error } = await supabase
      .from("live_class_links")
      .upsert({ class_id: classId, meet_link: link.trim(), updated_at: new Date().toISOString() });
    if (error) throw toError(error);
  },

  /** Cover image of the published course in the same category, used on live class cards. */
  async courseCovers(): Promise<Partial<Record<"mobile" | "web", string>>> {
    const { data, error } = await supabase
      .from("courses")
      .select("category, thumbnail_url")
      .eq("status", "published")
      .is("deleted_at", null)
      .not("thumbnail_url", "is", null)
      .abortSignal(queryTimeoutSignal());
    if (error) throw toError(error);
    const out: Partial<Record<"mobile" | "web", string>> = {};
    for (const c of (data ?? []) as { category: string; thumbnail_url: string }[]) {
      const key = c.category === "Mobile" ? "mobile" : c.category === "Web Development" ? "web" : null;
      if (key && !out[key]) out[key] = c.thumbnail_url;
    }
    return out;
  },

  // ── Admin ─────────────────────────────────────────────────────────
  async adminList(): Promise<LiveClass[]> {
    const { data, error } = await supabase
      .from("live_classes")
      .select("*")
      .order("sort_order")
      .order("created_at", { ascending: false })
      .abortSignal(queryTimeoutSignal());
    if (error) throw toError(error);
    return (data ?? []) as LiveClass[];
  },

  async get(id: string): Promise<LiveClass> {
    const { data, error } = await supabase
      .from("live_classes")
      .select("*")
      .eq("id", id)
      .abortSignal(queryTimeoutSignal())
      .single();
    if (error) throw toError(error);
    return data as LiveClass;
  },

  async create(input: LiveClassInput): Promise<LiveClass> {
    const { data, error } = await supabase.from("live_classes").insert(input).select().single();
    if (error) throw toError(error);
    return data as LiveClass;
  },

  async update(id: string, patch: Partial<LiveClassInput>): Promise<void> {
    const { error } = await supabase.from("live_classes").update(patch).eq("id", id);
    if (error) throw toError(error);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from("live_classes").delete().eq("id", id);
    if (error) throw toError(error);
  },

  /** Admin only: row-level security returns nothing to anyone else. */
  async registrations(classId?: string): Promise<LiveRegistration[]> {
    let query = supabase.from("live_registrations").select("*").order("created_at");
    if (classId) query = query.eq("class_id", classId);
    const { data, error } = await query.abortSignal(queryTimeoutSignal());
    if (error) throw toError(error);
    return (data ?? []) as LiveRegistration[];
  },

  async updateRegistration(
    id: string,
    patch: Partial<Pick<LiveRegistration, "status" | "on_waitlist" | "admin_note">>
  ): Promise<void> {
    const { error } = await supabase.from("live_registrations").update(patch).eq("id", id);
    if (error) throw toError(error);
  },

  async removeRegistration(id: string): Promise<void> {
    const { error } = await supabase.from("live_registrations").delete().eq("id", id);
    if (error) throw toError(error);
  },
};
