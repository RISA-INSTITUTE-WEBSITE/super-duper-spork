import Link from "next/link";
import type { Metadata } from "next";

import { requireLearningSession } from "@/lib/risa-staff-session";
import { assessmentDate, assessmentKinds } from "@/lib/risa-assessments";
import {
  calendarDays,
  eventConflicts,
  eventHref,
  eventTiming,
  getAcademicCalendar,
  parseCalendarDays,
  parseCalendarKind,
  type AcademicEvent,
} from "@/lib/risa-academic-calendar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Academic calendar",
  robots: { index: false, follow: false },
};

function CalendarEntry({
  event,
  sampledAt,
  overlap,
}: {
  event: AcademicEvent;
  sampledAt: number;
  overlap: boolean;
}) {
  const remaining = Date.parse(event.closes) - sampledAt;
  const timing = eventTiming(event, sampledAt);
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-xs font-bold uppercase tracking-wide text-[#286518]">
        {event.module}
      </p>
      <h3 className="mt-2 break-words text-lg font-bold">{event.title}</h3>
      <p className="mt-2 text-sm capitalize">
        {event.kind} · {timing}
        {typeof event.weight === "number" && " · " + event.weight + "% weight"}
      </p>
      <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-semibold">Opens</dt>
          <dd>{assessmentDate(event.opens)}</dd>
        </div>
        <div>
          <dt className="font-semibold">Closes</dt>
          <dd>{assessmentDate(event.closes)}</dd>
        </div>
      </dl>
      {remaining > 0 && remaining <= 7 * 86400000 && (
        <p className="mt-3 text-sm font-semibold text-amber-900">
          Closes within seven days
        </p>
      )}
      {overlap && (
        <p className="mt-2 text-sm text-amber-900">
          Overlaps another exam availability window. Check the actual sitting
          instructions.
        </p>
      )}
      <Link
        href={eventHref(event)}
        className="mt-4 inline-flex min-h-11 items-center font-bold text-[#286518] underline"
      >
        View {event.kind === "reassessment" ? "academic results" : "assessment"}
      </Link>
    </article>
  );
}

type Schedule = Awaited<ReturnType<typeof getAcademicCalendar>>;

function CalendarResults({
  schedule,
  kind,
}: {
  schedule: Schedule;
  kind: ReturnType<typeof parseCalendarKind>;
}) {
  const events = schedule?.events ?? [];
  const sampledAt = Date.parse(schedule?.sampledAt ?? "");
  const selected = events.filter((event) => kind === "all" || event.kind === kind);
  const overlaps = eventConflicts(events);
  const dueSoon = events.filter(
    (event) => Date.parse(event.closes) <= sampledAt + 7 * 86400000,
  ).length;

  return (
    <>
      {schedule === null ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          Schedule unavailable. Reload the page to try again.
        </p>
      ) : (
        <>
          {schedule.truncated && (
            <p
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 p-4"
            >
              The schedule exceeds its retrieval limit. Try a shorter range; some events
              may be omitted.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-2xl font-bold">{events.length}</p>
              <p className="text-sm">Available windows</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-2xl font-bold">{dueSoon}</p>
              <p className="text-sm">Closing in seven days</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-2xl font-bold">{overlaps.size}</p>
              <p className="text-sm">Overlapping exam windows</p>
            </div>
          </div>
          <p className="text-sm text-slate-600">
            Availability windows are not confirmed exam sitting times, and the calendar
            does not check submission completion. Imported calendars are snapshots, not
            live subscriptions.
          </p>
          <section aria-labelledby="calendar-heading">
            <h2 id="calendar-heading" className="mb-4 text-xl font-bold">
              Assessment schedule ({selected.length})
            </h2>
            {selected.length ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {selected.map((event) => (
                  <CalendarEntry
                    key={event.kind + event.id}
                    event={event}
                    sampledAt={sampledAt}
                    overlap={overlaps.has(event.id)}
                  />
                ))}
              </div>
            ) : (
              <p>No published windows match this range and filter.</p>
            )}
          </section>
        </>
      )}
    </>
  );
}

export default async function AcademicCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; kind?: string }>;
}) {
  const { token, identity } = await requireLearningSession();
  const query = await searchParams;
  const days = parseCalendarDays(query.days);
  const kind = parseCalendarKind(query.kind);
  const schedule = await getAcademicCalendar(token, identity.id, { days });
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-6xl space-y-6 px-5 py-8 sm:px-8"
    >
      <Link href="/students/dashboard" className="font-bold text-[#286518] underline">
        My Learning
      </Link>
      <header className="rounded-2xl bg-[#102b1a] p-6 text-white">
        <p className="text-xs font-semibold uppercase tracking-wider text-green-200">
          My academic schedule
        </p>
        <h1 className="mt-2 text-3xl font-bold">Academic calendar</h1>
        <p className="mt-3 max-w-2xl text-sm text-green-50">
          Published assessment windows and your approved reassessment schedules, in South
          African Standard Time (SAST).
        </p>
      </header>
      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 p-4"
      >
        <label className="text-sm font-semibold">
          Date range
          <select
            name="days"
            defaultValue={days}
            className="mt-1 block min-h-11 rounded border border-slate-300 bg-white p-2"
          >
            {calendarDays.map((value) => (
              <option key={value} value={value}>
                Next {value} days
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold">
          Assessment type
          <select
            name="kind"
            defaultValue={kind}
            className="mt-1 block min-h-11 rounded border border-slate-300 bg-white p-2 capitalize"
          >
            {["all", ...assessmentKinds, "reassessment"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-[#286518] px-4 font-semibold text-white"
        >
          Apply filters
        </button>
        {schedule && !schedule.truncated && (
          <a
            href={"/students/calendar/export?days=" + days + "&kind=" + kind}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 font-semibold text-[#286518]"
          >
            Export calendar (.ics)
          </a>
        )}
      </form>
      <CalendarResults schedule={schedule} kind={kind} />
    </main>
  );
}
