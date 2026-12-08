import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  eventConflicts,
  eventHref,
  eventTiming,
  getAcademicCalendar,
  parseCalendarDays,
  parseCalendarKind,
  type AcademicEvent,
} from "@/lib/risa-academic-calendar";
import { academicCalendarIcs } from "@/lib/risa-academic-calendar-ics";

const student = "10000000-0000-4000-8000-000000000001";
const course = "20000000-0000-4000-8000-000000000002";
const other = "20000000-0000-4000-8000-000000000003";
const id = "30000000-0000-4000-8000-000000000003";
const now = Date.parse("2026-12-05T00:00:00Z");
const event: AcademicEvent = {
  id,
  courseId: course,
  module: "Applied Physics",
  title: "Test",
  kind: "exam",
  opens: "2026-12-06T06:00:00Z",
  closes: "2026-12-06T09:00:00Z",
  weight: 20,
};
const row = {
  id,
  course_id: course,
  title: event.title,
  kind: event.kind,
  weight: 20,
  opens_at: event.opens,
  closes_at: event.closes,
  plan: { status: "published" },
};
const enrolled = [
  {
    status: "active",
    course: {
      id: course,
      slug: "physics",
      title: "Applied Physics",
      description: "Practice module",
    },
  },
];
const reassessment = {
  id: "40000000-0000-4000-8000-000000000004",
  course_id: course,
  student_id: student,
  status: "approved",
  opens_at: event.opens,
  closes_at: event.closes,
};
const fetchMock = vi.fn();
const reply = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });

beforeEach(() => {
  vi.stubEnv("RISA_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("RISA_SUPABASE_PUBLISHABLE_KEY", "public-test");
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("academic calendar", () => {
  it("limits filters to supported horizons and assessment types", () => {
    expect(parseCalendarDays("30")).toBe(30);
    expect(parseCalendarDays("180")).toBe(180);
    expect(parseCalendarDays("999")).toBe(90);
    expect(parseCalendarKind("exam")).toBe("exam");
    expect(parseCalendarKind("reassessment")).toBe("reassessment");
    expect(parseCalendarKind("exam&student_id=other")).toBe("all");
  });

  it("restricts visible events to owned enrolments, published plans and approved own requests", async () => {
    fetchMock
      .mockResolvedValueOnce(reply(enrolled))
      .mockResolvedValueOnce(
        reply([
          row,
          { ...row, course_id: other },
          { ...row, plan: { status: "draft" } },
          { ...row, kind: "bad" },
          { ...row, id: "bad" },
          { ...row, closes_at: "invalid" },
          { ...row, opens_at: "2026-01-01", closes_at: "2026-02-01" },
          { ...row, opens_at: "2028-01-01", closes_at: "2028-02-01" },
        ]),
      )
      .mockResolvedValueOnce(
        reply([
          reassessment,
          { ...reassessment, student_id: other },
          { ...reassessment, status: "pending" },
        ]),
      );
    const result = await getAcademicCalendar("learner-token", student, { days: 90, now });
    expect(result?.events.map((item) => item.kind)).toEqual(["exam", "reassessment"]);
    expect(result?.truncated).toBe(false);
    expect(fetchMock.mock.calls[1][0]).toContain("plan.status=eq.published");
    expect(fetchMock.mock.calls[1][0]).toContain("course_id=in.(" + course + ")");
    expect(fetchMock.mock.calls[2][0]).toContain("student_id=eq." + student);
    expect(fetchMock.mock.calls[2][0]).not.toContain("reason");
    expect(
      fetchMock.mock.calls.every(
        (call) => call[1].headers.Authorization === "Bearer learner-token",
      ),
    ).toBe(true);
  });

  it("does not request assessment windows for inactive enrolments", async () => {
    fetchMock
      .mockResolvedValueOnce(reply([{ ...enrolled[0], status: "completed" }]))
      .mockResolvedValueOnce(reply([reassessment]));
    expect(
      (await getAcademicCalendar("token", student, { days: 30, now }))?.events.map(
        (item) => item.kind,
      ),
    ).toEqual(["reassessment"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fails closed on invalid identity and unavailable sources", async () => {
    expect(await getAcademicCalendar("token", "bad", { days: 90, now })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(reply({}, 503));
    expect(await getAcademicCalendar("token", student, { days: 90, now })).toBeNull();
    fetchMock
      .mockResolvedValueOnce(reply(enrolled))
      .mockResolvedValueOnce(reply([], 503))
      .mockResolvedValueOnce(reply([]));
    expect(await getAcademicCalendar("token", student, { days: 90, now })).toBeNull();
  });

  it("signals truncation rather than exporting a silently incomplete list", async () => {
    fetchMock
      .mockResolvedValueOnce(reply(enrolled))
      .mockResolvedValueOnce(reply(Array.from({ length: 251 }, () => row)))
      .mockResolvedValueOnce(reply([]));
    const schedule = await getAcademicCalendar("token", student, { days: 90, now });
    expect(schedule?.events).toHaveLength(250);
    expect(schedule?.truncated).toBe(true);
  });

  it("classifies windows and detects only exam overlaps, not adjacent times", () => {
    expect(eventTiming(event, now)).toBe("Upcoming");
    expect(eventTiming(event, Date.parse(event.opens))).toBe("Open");
    expect(eventTiming(event, Date.parse(event.closes))).toBe("Closed");
    expect(
      eventConflicts([
        event,
        { ...event, id: "second" },
        { ...event, id: "adjacent", opens: event.closes, closes: "2026-12-06T10:00:00Z" },
        { ...event, id: "quiz", kind: "quiz" },
      ]),
    ).toEqual(new Set([event.id, "second"]));
    expect(eventHref(event)).toBe("/students/courses/" + course + "/assessments/" + id);
    expect(eventHref({ ...event, kind: "reassessment" })).toBe("/students/results");
  });

  it("uses UTC, stable identifiers, escaping and byte-safe folding in calendar snapshots", () => {
    const ics = academicCalendarIcs(
      [{ ...event, title: "A; B, C\nBEGIN:VEVENT\n" + "🧪".repeat(40) }],
      new Date(now).toISOString(),
    );
    expect(ics).toContain("DTSTART:20261206T060000Z\r\n");
    expect(ics).toContain("UID:exam-" + id + "@risa-academic-calendar");
    expect(ics).toContain("A\\; B\\, C\\nBEGIN:VEVENT\\n");
    expect(ics.match(/\r\nBEGIN:VEVENT\r\n/g)).toHaveLength(1);
    expect(ics.split("\r\n").every((line) => Buffer.byteLength(line, "utf8") <= 75)).toBe(
      true,
    );
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("TRANSP:TRANSPARENT");
  });
});
