# Academic calendar (RAAMS-26 first increment)

Students can open My Learning → Academic calendar to view published assessment
availability windows and their own approved reassessment windows. Range filters
are 30, 90 or 180 days; assessment types can be filtered. Dates are displayed in
Africa/Johannesburg. Closing-window indicators use server sample time. Overlap
indicators compare exam availability windows, not fixed examination appointments.

The calendar uses the learner's verified session, existing enrolment lookup and
existing row-level security. It explicitly filters assessment plans to published
status, limits assessments to active enrolled modules, and filters reassessment
requests by the authenticated learner and approved status. It retrieves schedule
metadata only; no questions, answer bodies, grades or request reasons. There is
no new database migration or mutation. Up to 250 events and the existing 50
enrolment limit are supported; truncated responses are labelled and not exportable.
Unavailable data is distinguished from an empty schedule.

The authenticated .ics download uses UTC timestamps, stable IDs, escaped text
and RFC 5545 byte folding. Events are marked transparent because the full
availability window does not represent a fixed busy period. Calendar imports are
snapshots, not subscriptions; re-import behavior depends on the calendar app.
No third-party calendar account is connected and no personal data is transmitted
automatically. The learner decides whether to import the file.

This does not create a formal examination sitting timetable, send reminders,
check submission completion, implement reassessment execution or change grading
policy. Fixed examination venues, conflict resolution, notification delivery and
staff scheduling remain subsequent work. Before release verify PostgREST relation
embedding and real-account behavior in a non-production environment.
