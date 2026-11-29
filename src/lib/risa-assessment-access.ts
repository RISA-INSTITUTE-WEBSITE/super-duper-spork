import { notFound } from "next/navigation";
import { requireLearningSession } from "./risa-staff-session";
import { getLecturerAssignments } from "./risa-lecturers";
import { isRisaAdministrator } from "./risa-admin-api";
import { uuidPattern } from "./risa-course-curriculum";
import { getEnrolledCourses } from "./student-learning-api";

export async function requireAssessmentStaff(courseId: string) {
  if (!uuidPattern.test(courseId)) {
    notFound();
  }
  const session = await requireLearningSession();
  const [admin, assignments] = await Promise.all([
    isRisaAdministrator(session.token, session.identity.id),
    getLecturerAssignments(session.token, session.identity.id),
  ]);
  if (!admin && !assignments?.some((item) => item.course_id === courseId)) {
    notFound();
  }
  return session;
}

export async function requireAssessmentLearner(courseId: string) {
  if (!uuidPattern.test(courseId)) {
    notFound();
  }
  const session = await requireLearningSession();
  const courses = await getEnrolledCourses(session.token, session.identity.id);
  if (!courses?.some((course) => course.id === courseId && course.status === "active")) {
    notFound();
  }
  return session;
}
