import { supabase, queryTimeoutSignal, toError } from "../lib/supabase";
import type {
  LiveClass,
  LiveLevel,
  LivePreferredTime,
  LiveRegistration,
} from "../types/db";

export type LiveClassInput = Omit<LiveClass, "id" | "created_at" | "updated_at">;

export interface RegistrationInput {
  name: string;
  phone: string;
  city: string;
  level: LiveLevel;
  preferred_time: LivePreferredTime;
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
  async register(classId: string, input: RegistrationInput): Promise<"registered" | "waitlist"> {
    const { data, error } = await supabase.rpc("register_for_live_class", {
      p_class_id: classId,
      p_name: input.name,
      p_phone: input.phone,
      p_city: input.city,
      p_level: input.level,
      p_preferred_time: input.preferred_time,
    });
    if (error) throw toError(error);
    return data as "registered" | "waitlist";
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
