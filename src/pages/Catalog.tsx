import type { CSSProperties, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CourseService } from "../services/courses.service";
import { LiveService } from "../services/live.service";
import type { Course, LiveClass } from "../types/db";
import { formatPrice } from "../components/CourseCard";
import CourseCover from "../components/CourseCover";
import IntroVideo from "../components/IntroVideo";
import Spinner from "../components/Spinner";
import ErrorMessage from "../components/ErrorMessage";
import { useSoloPlans } from "../components/SoloClass";
import { dayRange, daysUntil, formatTime, shortDate } from "../lib/live";
import "../home.css";

// ── data ────────────────────────────────────────────────────────────

interface Stats {
  lessons: number;
  seconds: number;
}

interface HomeCourse {
  course: Course;
  stats?: Stats;
  preview?: { id: string; duration_seconds: number };
}

function useHomeData() {
  const coursesQuery = useQuery({
    queryKey: ["courses", { page: 1, search: "", category: "All" }],
    queryFn: () => CourseService.list({ page: 1 }),
  });
  const ids = (coursesQuery.data?.courses ?? []).map((c) => c.id);
  const previewsQuery = useQuery({
    queryKey: ["preview-lessons", ids],
    queryFn: () => CourseService.previewLessons(ids),
    enabled: ids.length > 0,
  });
  const statsQuery = useQuery({
    queryKey: ["course-stats", ids],
    queryFn: async () => {
      const out: Record<string, Stats> = {};
      await Promise.all(
        ids.map(async (id) => {
          const mods = await CourseService.syllabus(id);
          const lessons = mods.flatMap((m) => m.lessons);
          out[id] = {
            lessons: lessons.length,
            seconds: lessons.reduce((s, l) => s + (l.duration_seconds || 0), 0),
          };
        })
      );
      return out;
    },
    enabled: ids.length > 0,
  });
  const liveQuery = useQuery({ queryKey: ["live-classes"], queryFn: () => LiveService.listPublished() });

  const courses: HomeCourse[] = (coursesQuery.data?.courses ?? []).map((course) => ({
    course,
    stats: statsQuery.data?.[course.id],
    preview: previewsQuery.data?.[course.id],
  }));
  const live = (liveQuery.data ?? []).find((c) => {
    const d = daysUntil(c);
    return d === null || d >= 0;
  }) ?? liveQuery.data?.[0];

  return { coursesQuery, courses, live };
}

// ── shared bits ─────────────────────────────────────────────────────

const HERO_TITLE = "Baro apps iyo websites adigoo AI isticmaalaya";
const HERO_POINTS = ["Af Soomaali", "Hal mar bixi", "Waligaa adiga ayaa leh"];

/** Short length for tight boxes: "49m", "1h 15m". */
function hoursShort(seconds: number): string {
  if (!seconds) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** Video length like a player: "0:41", "3:05". */
function clock(seconds: number): string {
  const t = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

function courseName(c: Course): string {
  const t = c.title.trim();
  if (c.category === "Mobile") return "Mobile App + AI";
  if (c.category === "Web Development") return "Web Development";
  return t;
}

function color(c: Course): string {
  return c.category === "Mobile" ? "109 74 255" : "37 123 255";
}

function priceText(c: Course): string {
  return c.status === "coming_soon" ? "Dhawaan" : formatPrice(c.price, c.currency).replace(".00", "");
}

function Cover({ course, className }: { course: Course; className?: string }) {
  return course.thumbnail_url ? (
    <img className={className} src={course.thumbnail_url} alt="" loading="lazy" />
  ) : (
    <span className={className}>
      <CourseCover course={course} />
    </span>
  );
}

function PreviewLink({ hc, className, children }: { hc: HomeCourse; className: string; children?: ReactNode }) {
  if (!hc.preview) return null;
  return (
    <Link to={`/course/${hc.course.id}`} state={{ playPreview: true }} className={className}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
      </svg>
      {children ?? "Daawo bilaash"}
    </Link>
  );
}

function liveWhen(c: LiveClass): string {
  const parts: string[] = [];
  if (c.start_date) parts.push(`Bilow ${shortDate(c.start_date)}`);
  if (c.class_days.length) parts.push(dayRange(c.class_days));
  if (c.start_time) parts.push(formatTime(c.start_time));
  return parts.join(" · ");
}

function LiveBox({ live, variant }: { live?: LiveClass; variant: string }) {
  const plans = useSoloPlans();
  const open = (plans.data ?? []).filter((p) => p.is_open && p.price != null);
  if (!live && open.length > 0) {
    return (
      <Link to="/live" className={`hl hl-${variant}`}>
        <span className="hl-badge">● 1-1</span>
        <span className="hl-body">
          <b>Macallin Gaar ah</b>
          <span>Adiga iyo macallinka oo keliya</span>
          <span className="hl-sub">App ama website, af Soomaali</span>
        </span>
        <span className="hl-go">Fiiri →</span>
      </Link>
    );
  }
  if (!live) return null;
  const d = daysUntil(live);
  return (
    <Link to="/live" className={`hl hl-${variant}`}>
      <span className="hl-badge">● Fasal toos ah</span>
      <span className="hl-body">
        <b>{live.title.replace(/\s+/g, " ")}</b>
        <span>{liveWhen(live)}</span>
        <span className="hl-sub">
          Google Meet · koox yar
          {d !== null && d > 0 ? ` · ${d} maalmood kadib` : ""}
        </span>
      </span>
      <span className="hl-go">Fiiri →</span>
    </Link>
  );
}

function Hero({ variant }: { variant: string }) {
  return (
    <header className={`hh hh-${variant}`}>
      <h1>{HERO_TITLE}</h1>
      <ul>
        {HERO_POINTS.map((p) => (
          <li key={p}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {p}
          </li>
        ))}
      </ul>
    </header>
  );
}

function Shell({
  variant,
  coursesQuery,
  live,
  children,
  dark,
}: {
  variant: string;
  coursesQuery: ReturnType<typeof useHomeData>["coursesQuery"];
  live?: LiveClass;
  children: ReactNode;
  dark?: boolean;
}) {
  return (
    <div className={`rd hp hp-${variant} ${dark ? "hp-dark" : ""}`}>
      <Hero variant={variant} />
      {coursesQuery.isPending ? (
        <Spinner label="Koorsooyinka ayaa la soo saarayaa…" />
      ) : coursesQuery.isError ? (
        <ErrorMessage error={coursesQuery.error} onRetry={() => coursesQuery.refetch()} />
      ) : (
        children
      )}
      <LiveBox live={live} variant={variant} />
      <IntroVideo />
    </div>
  );
}

// ── page: the courses as wide rows ──────────────────────────────────

export default function Catalog() {
  const { coursesQuery, courses, live } = useHomeData();
  return (
    <Shell variant="3" coursesQuery={coursesQuery} live={live}>
      <div className="d3-list">
        {courses.map((hc, i) => (
          <article key={hc.course.id} className="d3-row" style={{ "--c": color(hc.course) } as CSSProperties}>
            <Link
              to={`/course/${hc.course.id}`}
              state={hc.preview ? { playPreview: true } : undefined}
              className="d3-media"
              aria-label={hc.preview ? `Daawo hordhaca ${courseName(hc.course)}` : courseName(hc.course)}
            >
              <Cover course={hc.course} className="d3-img" />
              <span className="d3-num">{i + 1}</span>
              {hc.preview && (
                <>
                  <span className="d3-play" aria-hidden>
                    <svg viewBox="0 0 24 24">
                      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
                    </svg>
                  </span>
                  <span className="d3-bar" aria-hidden>
                    <span className="d3-bar-label">Daawo hordhac</span>
                    <span className="d3-bar-track">
                      <i />
                    </span>
                    <span className="d3-bar-time">{clock(hc.preview.duration_seconds)}</span>
                  </span>
                </>
              )}
            </Link>
            <div className="d3-body">
              <h2>
                <Link to={`/course/${hc.course.id}`}>{courseName(hc.course)}</Link>
              </h2>
              <dl>
                <div>
                  <dt>Qiimaha</dt>
                  <dd>{priceText(hc.course)}</dd>
                </div>
                <div>
                  <dt>Casharro</dt>
                  <dd>{hc.stats ? hc.stats.lessons : "…"}</dd>
                </div>
                <div>
                  <dt>Muddada</dt>
                  <dd>{hc.stats ? hoursShort(hc.stats.seconds) : "…"}</dd>
                </div>
              </dl>
              <p className="d3-once">Hal mar bixi · waligaa adiga ayaa leh</p>
              <div className="d3-actions">
                <Link to={`/course/${hc.course.id}`} className="d3-open">
                  Fiiri koorsada →
                </Link>
                <PreviewLink hc={hc} className="d3-preview" />
              </div>
            </div>
          </article>
        ))}
      </div>
    </Shell>
  );
}

