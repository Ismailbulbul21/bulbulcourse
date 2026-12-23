export type Role = "student" | "admin";
export type CourseStatus = "draft" | "coming_soon" | "published" | "archived";
export type PurchaseStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "expired"
  | "cancelled"
  | "refunded";
/** EVC / ZAAD / SAHAL go through WaafiPay; EDAHAB and CARD through Sifalo Pay. */
export type PaymentChannel = "EVC" | "ZAAD" | "SAHAL" | "EDAHAB" | "CARD";

export interface Profile {
  id: string;
  full_name: string;
  role: Role;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Course {
  id: string;
  title: string;
  description: string;
  category: string;
  price: number;
  /** Old price — when > price the UI shows a crossed-out discount. */
  compare_at_price: number | null;
  currency: string;
  thumbnail_url: string | null;
  status: CourseStatus;
  created_by: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Module {
  id: string;
  course_id: string;
  title: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface LessonResource {
  name: string;
  url: string;
}

export interface Lesson {
  id: string;
  module_id: string;
  course_id: string;
  title: string;
  description: string;
  /** Contabo object path (e.g. videos/<course>/<lesson>/file.mp4) — never a URL. */
  video_key: string | null;
  duration_seconds: number;
  is_preview: boolean;
  sort_order: number;
  resources: LessonResource[];
  created_at: string;
  updated_at: string;
}

export interface ModuleWithLessons extends Module {
  lessons: Lesson[];
}

export interface Purchase {
  id: string;
  user_id: string;
  course_id: string;
  amount: number;
  currency: string;
  status: PurchaseStatus;
  payment_channel: PaymentChannel | null;
  payment_reference: string | null;
  phone_number: string | null;
  failure_code: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface PurchaseWithCourse extends Purchase {
  courses: Course | null;
}

export interface Progress {
  id: string;
  user_id: string;
  lesson_id: string;
  course_id: string;
  last_position_seconds: number;
  completed: boolean;
  updated_at: string;
}

export interface CourseComment {
  id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  user_id: string;
  author_name: string;
  author_is_admin: boolean;
}

/** Row returned by the get_course_syllabus RPC (no video_key — safe for anonymous). */
export interface SyllabusRow {
  module_id: string;
  module_title: string;
  module_sort: number;
  lesson_id: string | null;
  lesson_title: string | null;
  lesson_sort: number | null;
  duration_seconds: number | null;
  is_preview: boolean | null;
  has_video: boolean | null;
}

export interface SyllabusLesson {
  id: string;
  title: string;
  sort_order: number;
  duration_seconds: number;
  is_preview: boolean;
  has_video: boolean;
}

export interface SyllabusModule {
  id: string;
  title: string;
  sort_order: number;
  lessons: SyllabusLesson[];
}

// ── Fasallo Toos ah (live group classes) ───────────────────────────
export type LiveCategory = "mobile" | "web";
export type LiveLevel = "beginner" | "some" | "experienced";
export type LivePreferredTime = "morning" | "afternoon" | "evening" | "any";
/** pending = a payment waiting on the student's phone (holds the seat for 10 minutes). */
export type LiveRegistrationStatus = "pending" | "new" | "contacted" | "paid" | "cancelled";

export interface LiveClass {
  id: string;
  category: LiveCategory;
  title: string;
  description: string;
  /** yyyy-mm-dd, or null while the date is not decided. */
  start_date: string | null;
  /** 0 = Sunday (Axad) … 6 = Saturday (Sabti). */
  class_days: number[];
  /** hh:mm:ss in Somalia time, or null while not decided. */
  start_time: string | null;
  duration_minutes: number;
  weeks: number | null;
  seats: number;
  /** Price of the whole class, or null while not set. */
  price: number | null;
  currency: string;
  is_published: boolean;
  registration_open: boolean;
  sort_order: number;
  /** Set on a private 1-on-1 class: the only student who can see and pay for it. */
  for_user: string | null;
  created_at: string;
  updated_at: string;
}

/** Price of one month of 1-on-1 lessons in a subject. */
export interface SoloPlan {
  category: LiveCategory;
  price: number | null;
  currency: string;
  is_open: boolean;
}

export interface SoloRequest {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  category: LiveCategory;
  /** The student's answers (null on requests older than the questions). */
  coded: "no" | "some" | "yes" | null;
  has_computer: boolean | null;
  day_part: "morning" | "afternoon" | "evening" | null;
  ready_to_pay: boolean | null;
  /** 1 to 3; a month is 4 weeks. */
  months: number;
  /** Agreed on WhatsApp and set when approved; hh:mm:ss in Somalia time. */
  class_days: number[] | null;
  start_time: string | null;
  /** The total for all the months, as the student saw it when asking. */
  price: number;
  currency: string;
  /** Paid is not here: it is the class registration that turns "paid". */
  status: "new" | "approved" | "declined" | "cancelled";
  /** The private class the student pays for (null only on old requests). */
  class_id: string | null;
  /** Shown to the student when the admin says no. */
  decline_reason: string;
  /** Set when a paid request is declined: money owed back, then sent back. */
  refund: "due" | "done" | null;
  created_at: string;
  updated_at: string;
}

/** Free live lesson with a public sign-up page (/cashar/<id>). */
export interface FreeLesson {
  id: string;
  title: string;
  description: string;
  starts_at: string;
  duration_minutes: number;
  /** Open for new sign-ups. */
  is_open: boolean;
  created_at: string;
  updated_at: string;
}

/** Given only after signing up. */
export interface FreeLessonLinks {
  whatsapp_link: string;
  lesson_link: string;
}

export interface FreeLessonSignup {
  id: string;
  lesson_id: string;
  name: string;
  phone: string;
  created_at: string;
}

export interface LiveRegistration {
  id: string;
  class_id: string;
  name: string;
  /** Digits only, with the country code (e.g. 252611234567). */
  /** Empty for card payers (they give no number). */
  phone: string | null;
  city: string | null;
  level: LiveLevel | null;
  preferred_time: LivePreferredTime;
  on_waitlist: boolean;
  status: LiveRegistrationStatus;
  admin_note: string;
  /** Student account (null for sign-ups from before log-in was required). */
  user_id: string | null;
  amount: number | null;
  currency: string | null;
  payment_channel: PaymentChannel | null;
  payment_reference: string | null;
  created_at: string;
  updated_at: string;
}
