import type { AcademicEvent } from "./risa-academic-calendar";

function calendarText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

function calendarDate(value: string) {
  return new Date(value)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

/** RFC 5545: fold at 75 UTF-8 octets without splitting a code point. */
function fold(line: string) {
  const encoder = new TextEncoder();
  const lines: string[] = [];
  let part = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      lines.push(part);
      part = " ";
      size = 1;
    }
    part += char;
    size += bytes;
  }
  lines.push(part);
  return lines.join("\r\n");
}

export function academicCalendarIcs(events: AcademicEvent[], sampledAt: string) {
  const stamp = calendarDate(sampledAt);
  const entries = events.flatMap((event) => [
    "BEGIN:VEVENT",
    "UID:" + event.kind + "-" + event.id + "@risa-academic-calendar",
    "DTSTAMP:" + stamp,
    "DTSTART:" + calendarDate(event.opens),
    "DTEND:" + calendarDate(event.closes),
    "SUMMARY:" + calendarText(event.module + " — " + event.title),
    "DESCRIPTION:" +
      calendarText(
        "Published availability window, not a fixed sitting time. Check RISA for changes.",
      ),
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ]);
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//RISA//Academic Calendar//EN",
      "CALSCALE:GREGORIAN",
      ...entries,
      "END:VCALENDAR",
    ]
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}
