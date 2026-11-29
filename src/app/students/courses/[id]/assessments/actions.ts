"use server";

import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAssessments, submitAttestedAssessment } from "@/lib/risa-assessments";
import { requireAssessmentLearner } from "@/lib/risa-assessment-access";
import { startAttempt } from "@/lib/risa-assessment-grading";
import { uuidPattern } from "@/lib/risa-course-curriculum";

export async function submitAssessmentAction(form: FormData) {
  const courseId = String(form.get("courseId") ?? "");
  const assessmentId = String(form.get("assessmentId") ?? "");
  const { token } = await requireAssessmentLearner(courseId);
  if (!uuidPattern.test(assessmentId)) {
    notFound();
  }
  const assessments = await getAssessments(token, courseId);
  if (!assessments?.some((item) => item.id === assessmentId)) {
    notFound();
  }
  const answers = Object.fromEntries(
    Array.from(form.entries()).flatMap(([key, value]) =>
      key.startsWith("answer_") && typeof value === "string"
        ? [[key.slice(7), value]]
        : [],
    ),
  );
  const saved =
    form.get("integrity") === "confirmed" &&
    (await submitAttestedAssessment(token, assessmentId, answers));
  const path = "/students/courses/" + courseId + "/assessments/" + assessmentId;
  revalidatePath(path);
  redirect(path + "?result=" + (saved ? "submitted" : "failed"));
}

export async function startAssessmentAction(form: FormData) {
  const courseId = String(form.get("courseId") ?? "");
  const assessmentId = String(form.get("assessmentId") ?? "");
  const { token } = await requireAssessmentLearner(courseId);
  if (!uuidPattern.test(assessmentId)) {
    notFound();
  }
  const assessments = await getAssessments(token, courseId);
  if (!assessments?.some((item) => item.id === assessmentId)) {
    notFound();
  }
  const saved = await startAttempt(token, assessmentId);
  redirect(
    "/students/courses/" +
      courseId +
      "/assessments/" +
      assessmentId +
      "?result=" +
      (saved ? "started" : "failed"),
  );
}
