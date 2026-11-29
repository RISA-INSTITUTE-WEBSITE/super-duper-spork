"use server";

import { redirect, notFound } from "next/navigation";
import { requireAssessmentStaff } from "@/lib/risa-assessment-access";
import { uuidPattern } from "@/lib/risa-course-curriculum";
import { proposeAmendment, decideAppeal } from "@/lib/risa-assessment-integrity";

function field(form: FormData, name: string) {
  return String(form.get(name) ?? "");
}

export async function appealStaffAction(form: FormData) {
  const courseId = field(form, "courseId");
  const planId = field(form, "planId");
  const { token } = await requireAssessmentStaff(courseId);
  if (!uuidPattern.test(planId)) {
    notFound();
  }
  const id = field(form, "appealId");
  const note = field(form, "note");
  const saved =
    field(form, "operation") === "propose"
      ? await proposeAmendment(token, {
          id,
          earned: field(form, "earned").trim() ? Number(field(form, "earned")) : NaN,
          note,
        })
      : await decideAppeal(token, { id, decision: field(form, "decision"), note });
  redirect(
    "/lecturers/" +
      courseId +
      "/assessments/gradebook/" +
      planId +
      "/appeals?result=" +
      (saved ? "saved" : "failed"),
  );
}
