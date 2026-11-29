"use server";

import { notFound, redirect } from "next/navigation";
import { requireAssessmentStaff } from "@/lib/risa-assessment-access";
import { uuidPattern } from "@/lib/risa-course-curriculum";
import {
  requestReview,
  reviewResult,
  publishResult,
  decideReassessment,
} from "@/lib/risa-assessment-results";

function field(form: FormData, name: string) {
  return String(form.get(name) ?? "");
}

async function perform(token: string, planId: string, form: FormData) {
  const id = field(form, "recordId");
  switch (field(form, "operation")) {
    case "request":
      return requestReview(token, planId, id);
    case "review":
      return reviewResult(token, {
        id,
        decision: field(form, "decision"),
        note: field(form, "note"),
      });
    case "publish":
      return publishResult(token, id);
    case "reassessment":
      return decideReassessment(token, {
        id,
        decision: field(form, "decision"),
        note: field(form, "note"),
        opens: field(form, "opens"),
        closes: field(form, "closes"),
      });
    default:
      return false;
  }
}

export async function resultAction(form: FormData) {
  const courseId = field(form, "courseId");
  const planId = field(form, "planId");
  const { token } = await requireAssessmentStaff(courseId);
  if (!uuidPattern.test(planId)) {
    notFound();
  }
  const saved = await perform(token, planId, form);
  redirect(
    "/lecturers/" +
      courseId +
      "/assessments/gradebook/" +
      planId +
      "?result=" +
      (saved ? "saved" : "failed"),
  );
}
