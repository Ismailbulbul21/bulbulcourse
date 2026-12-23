import { supabase, queryTimeoutSignal, toError } from "../lib/supabase";
import type { FreeLesson, FreeLessonLinks, FreeLessonSignup } from "../types/db";

export type FreeLessonFull = FreeLesson & { links: FreeLessonLinks | null; signups: number };

export interface FreeLessonInput {
  title: string;
  description: string;
  starts_at: string;
  duration_minutes: number;
  is_open: boolean;
  whatsapp_link: string;
  lesson_link: string;
}

/** Free live lessons: sign up with name + WhatsApp (no account), then join the WhatsApp group. */
export const FreeService = {
  /** One lesson, or without an id the next one that is open. Null when there is none. */
  async lesson(id?: string): Promise<FreeLesson | null> {
    let query = supabase.from("free_lessons").select("*");
    query = id
      ? query.eq("id", id)
      : query
          .eq("is_open", true)
          // Still shown while it is running.
          .gte("starts_at", new Date(Date.now() - 60 * 60_000).toISOString())
          .order("starts_at")
          .limit(1);
    const { data, error } = await query.abortSignal(queryTimeoutSignal()).maybeSingle();
    if (error) throw toError(error);
    return data as FreeLesson | null;
  },

  /** Signs up (the same number again changes nothing) and returns the private links. */
  async join(id: string, name: string, phone: string): Promise<FreeLessonLinks> {
    const { data, error } = await supabase.rpc("join_free_lesson", { p_lesson: id, p_name: name, p_phone: phone });
    if (error) throw toError(error);
    const row = (data as FreeLessonLinks[] | null)?.[0];
    if (!row) throw new Error("Link-ga lama helin. Fadlan mar kale isku day.");
    return row;
  },

  // ── Admin ──
  async adminList(): Promise<FreeLessonFull[]> {
    const { data, error } = await supabase
      .from("free_lessons")
      .select("*, free_lesson_links(whatsapp_link, lesson_link), free_lesson_signups(count)")
      .order("starts_at", { ascending: false })
      .abortSignal(queryTimeoutSignal());
    if (error) throw toError(error);
    return (data ?? []).map(({ free_lesson_links, free_lesson_signups, ...l }) => ({
      ...(l as FreeLesson),
      links: ((Array.isArray(free_lesson_links) ? free_lesson_links[0] : free_lesson_links) ?? null) as FreeLessonLinks | null,
      signups: (free_lesson_signups as { count: number }[])?.[0]?.count ?? 0,
    }));
  },

  async save(id: string | null, v: FreeLessonInput): Promise<string> {
    const { data, error } = await supabase.rpc("save_free_lesson", {
      p_id: id,
      p_title: v.title,
      p_description: v.description,
      p_starts_at: v.starts_at,
      p_duration: v.duration_minutes,
      p_is_open: v.is_open,
      p_whatsapp: v.whatsapp_link,
      p_lesson_link: v.lesson_link,
    });
    if (error) throw toError(error);
    return data as string;
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from("free_lessons").delete().eq("id", id);
    if (error) throw toError(error);
  },

  /** Newest first. The server gives at most 1000 rows a time. */
  async signups(id: string): Promise<FreeLessonSignup[]> {
    const all: FreeLessonSignup[] = [];
    for (;;) {
      const { data, error } = await supabase
        .from("free_lesson_signups")
        .select("*")
        .eq("lesson_id", id)
        .order("created_at", { ascending: false })
        .order("id")
        .range(all.length, all.length + 999)
        .abortSignal(queryTimeoutSignal());
      if (error) throw toError(error);
      all.push(...((data ?? []) as FreeLessonSignup[]));
      if ((data?.length ?? 0) < 1000) return all;
    }
  },

  async removeSignup(id: string): Promise<void> {
    const { error } = await supabase.from("free_lesson_signups").delete().eq("id", id);
    if (error) throw toError(error);
  },
};
