import { supabase, queryTimeoutSignal, toError } from "../lib/supabase";
import type { LiveCategory, LiveClass, SoloPlan, SoloRequest } from "../types/db";

/** A request with its private class (no days until approved). */
export type SoloRequestFull = SoloRequest & { live_classes: LiveClass | null };

export interface SoloInput {
  category: LiveCategory;
  coded: "no" | "some" | "yes";
  hasComputer: boolean;
  dayPart: "morning" | "afternoon" | "evening";
  months: number;
  readyToPay: boolean;
  phone: string;
  name: string;
}

/** 1-on-1 classes: request → student pays (as a private live class) → admin sets the days, or declines. */
export const SoloService = {
  async plans(): Promise<SoloPlan[]> {
    const { data, error } = await supabase
      .from("solo_plans")
      .select("*")
      .order("category")
      .abortSignal(queryTimeoutSignal());
    if (error) throw toError(error);
    return (data ?? []) as SoloPlan[];
  },

  /** Newest first. Pass the student's id; the admin list leaves it out. */
  async requests(userId?: string): Promise<SoloRequestFull[]> {
    let query = supabase
      .from("solo_requests")
      .select("*, live_classes(*)")
      .order("created_at", { ascending: false });
    if (userId) query = query.eq("user_id", userId);
    const { data, error } = await query.abortSignal(queryTimeoutSignal());
    if (error) throw toError(error);
    return (data ?? []) as unknown as SoloRequestFull[];
  },

  /** Returns the new request's id. */
  async send(input: SoloInput): Promise<string> {
    const { data, error } = await supabase.rpc("request_solo_class", {
      p_category: input.category,
      p_coded: input.coded,
      p_has_computer: input.hasComputer,
      p_day_part: input.dayPart,
      p_months: input.months,
      p_ready_to_pay: input.readyToPay,
      p_phone: input.phone,
      p_name: input.name,
    });
    if (error) throw toError(error);
    return data as string;
  },

  /** The student cancels a request that is not paid. */
  async close(id: string): Promise<void> {
    const { error } = await supabase.rpc("close_solo_request", { p_id: id });
    if (error) throw toError(error);
  },

  // ── Admin ──
  async decline(id: string, reason: string): Promise<void> {
    const { error } = await supabase.rpc("decline_solo_request", { p_id: id, p_reason: reason });
    if (error) throw toError(error);
  },
  async markRefunded(id: string): Promise<void> {
    const { error } = await supabase.rpc("mark_solo_refunded", { p_id: id });
    if (error) throw toError(error);
  },

  async savePlan(category: LiveCategory, patch: Pick<SoloPlan, "price" | "is_open">): Promise<void> {
    const { data, error } = await supabase
      .from("solo_plans")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("category", category)
      .select("category");
    if (error) throw toError(error);
    if (!data?.length) throw new Error("Not saved. Log in again as admin and try once more.");
  },

  async approve(
    id: string,
    v: { days: number[]; time: string; startDate: string; meetLink: string }
  ): Promise<void> {
    const { error } = await supabase.rpc("approve_solo_request", {
      p_id: id,
      p_days: v.days,
      p_time: v.time,
      p_start_date: v.startDate,
      p_meet_link: v.meetLink,
    });
    if (error) throw toError(error);
  },
};
