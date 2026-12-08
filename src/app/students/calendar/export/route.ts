import { requireLearningSession } from "@/lib/risa-staff-session";
import {
  getAcademicCalendar,
  parseCalendarDays,
  parseCalendarKind,
} from "@/lib/risa-academic-calendar";
import { academicCalendarIcs } from "@/lib/risa-academic-calendar-ics";

export const dynamic = "force-dynamic";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex",
};

export async function GET(request: Request) {
  const { token, identity } = await requireLearningSession();
  const params = new URL(request.url).searchParams;
  const days = parseCalendarDays(params.get("days") ?? undefined);
  const kind = parseCalendarKind(params.get("kind") ?? undefined);
  const schedule = await getAcademicCalendar(token, identity.id, { days });
  if (!schedule || schedule.truncated) {
    return new Response(
      "Calendar is unavailable or exceeds the export limit. Try a shorter date range.",
      { status: 503, headers: privateHeaders },
    );
  }
  const events = schedule.events.filter((event) => kind === "all" || event.kind === kind);
  return new Response(academicCalendarIcs(events, schedule.sampledAt), {
    headers: {
      ...privateHeaders,
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="risa-academic-calendar.ics"',
      "X-Content-Type-Options": "nosniff",
    },
  });
}
