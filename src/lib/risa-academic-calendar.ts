import { readRows, assessmentKinds } from "./risa-assessments";
import { uuidPattern } from "./risa-course-curriculum";
import { getEnrolledCourses, type EnrolledCourse } from "./student-learning-api";

export const calendarDays = [30, 90, 180] as const;
export type CalendarDays = (typeof calendarDays)[number];
export type CalendarKind = (typeof assessmentKinds)[number] | "reassessment";
export type AcademicEvent = {
  id: string;
  courseId: string;
  module: string;
  title: string;
  kind: CalendarKind;
  opens: string;
  closes: string;
  weight?: number;
};

type ScheduleRow = {
  id: string;
  course_id: string;
  title: string;
  kind: CalendarKind;
  weight: number;
  opens_at: string;
  closes_at: string;
  plan: { status: string };
};

type ReassessmentRow = {
  id: string;
  course_id: string;
  student_id: string;
  status: string;
  opens_at: string;
  closes_at: string;
};

export function parseCalendarDays(value?: string): CalendarDays {
  return value === "30" ? 30 : value === "180" ? 180 : 90;
}

export function parseCalendarKind(value?: string): CalendarKind | "all" {
  return value === "reassessment" || assessmentKinds.some((kind) => kind === value)
    ? (value as CalendarKind)
    : "all";
}

function validWindow(event: AcademicEvent, now: number, until: number) {
  const { opens, closes } = event;
  if (typeof opens !== "string" || typeof closes !== "string") {
    return false;
  }
  const start = Date.parse(opens);
  const end = Date.parse(closes);
  return (
    Number.isFinite(start) &&
    Number.isFinite(end) &&
    end > start &&
    end > now &&
    start < until
  );
}

function toAssessment(row: ScheduleRow, courses: EnrolledCourse[]): AcademicEvent | null {
  const course = courses.find(
    (item) =>
      item.id === row.course_id && item.status === "active" && uuidPattern.test(item.id),
  );
  if (!course || !uuidPattern.test(row.id) || row.plan?.status !== "published") {
    return null;
  }
  if (
    !assessmentKinds.some((kind) => kind === row.kind) ||
    typeof row.title !== "string"
  ) {
    return null;
  }
  return {
    id: row.id,
    courseId: course.id,
    module: course.title,
    title: row.title,
    kind: row.kind,
    opens: row.opens_at,
    closes: row.closes_at,
    weight: row.weight,
  };
}

function toReassessment(
  row: ReassessmentRow,
  courses: EnrolledCourse[],
  studentId: string,
): AcademicEvent | null {
  const course = courses.find(
    (item) => item.id === row.course_id && uuidPattern.test(item.id),
  );
  if (
    !course ||
    row.student_id !== studentId ||
    row.status !== "approved" ||
    !uuidPattern.test(row.id)
  ) {
    return null;
  }
  return {
    id: row.id,
    courseId: course.id,
    module: course.title,
    title: "Approved reassessment window",
    kind: "reassessment",
    opens: row.opens_at,
    closes: row.closes_at,
  };
}

const maxEvents = 250;

async function readAssessmentWindows(
  token: string,
  courses: EnrolledCourse[],
  dates: string,
) {
  const ids = courses
    .filter((course) => course.status === "active" && uuidPattern.test(course.id))
    .map((course) => course.id);
  if (!ids.length) {
    return [];
  }
  return readRows<ScheduleRow>(
    token,
    "risa_assessments?select=id,course_id,title,kind,weight,opens_at,closes_at,plan:risa_assessment_plans!inner(status)" +
      "&plan.status=eq.published&course_id=in.(" +
      ids.join(",") +
      ")" +
      dates,
  );
}

export async function getAcademicCalendar(
  token: string,
  studentId: string,
  options: { days: CalendarDays; now?: number },
) {
  if (!uuidPattern.test(studentId)) {
    return null;
  }
  const now = options.now ?? Date.now();
  const until = now + options.days * 86400000;
  const courses = await getEnrolledCourses(token, studentId);
  if (!courses) {
    return null;
  }
  const dates =
    "&closes_at=gt." +
    encodeURIComponent(new Date(now).toISOString()) +
    "&opens_at=lt." +
    encodeURIComponent(new Date(until).toISOString()) +
    "&order=closes_at.asc,id.asc&limit=251";
  const [assessments, reassessments] = await Promise.all([
    readAssessmentWindows(token, courses, dates),
    readRows<ReassessmentRow>(
      token,
      "risa_reassessment_requests?select=id,course_id,student_id,status,opens_at,closes_at&student_id=eq." +
        studentId +
        "&status=eq.approved" +
        dates,
    ),
  ]);
  if (!assessments || !reassessments) {
    return null;
  }
  const events = [
    ...assessments.filter(Boolean).map((row) => toAssessment(row, courses)),
    ...reassessments
      .filter(Boolean)
      .map((row) => toReassessment(row, courses, studentId)),
  ]
    .filter((event): event is AcademicEvent => event !== null)
    .filter((event) => validWindow(event, now, until))
    .sort(
      (a, b) => Date.parse(a.closes) - Date.parse(b.closes) || a.id.localeCompare(b.id),
    );
  return {
    events: events.slice(0, maxEvents),
    truncated:
      courses.length >= 50 ||
      Math.max(assessments.length, reassessments.length, events.length) > maxEvents,
    sampledAt: new Date(now).toISOString(),
  };
}

export function eventHref(event: AcademicEvent) {
  return event.kind === "reassessment"
    ? "/students/results"
    : "/students/courses/" + event.courseId + "/assessments/" + event.id;
}

export function eventTiming(event: AcademicEvent, now: number) {
  const end = Date.parse(event.closes);
  if (end <= now) {
    return "Closed";
  }
  if (Date.parse(event.opens) > now) {
    return "Upcoming";
  }
  return "Open";
}

export function eventConflicts(events: AcademicEvent[]) {
  // These are overlaps of availability windows, not proof of exam clashes.
  const exams = events.filter((event) => event.kind === "exam");
  const ids = new Set<string>();
  for (const [index, event] of exams.entries()) {
    for (const other of exams.slice(index + 1)) {
      if (
        Date.parse(event.opens) < Date.parse(other.closes) &&
        Date.parse(other.opens) < Date.parse(event.closes)
      ) {
        ids.add(event.id);
        ids.add(other.id);
      }
    }
  }
  return ids;
}
