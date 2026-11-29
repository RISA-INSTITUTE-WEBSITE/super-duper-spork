"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { authorAssessment } from "@/lib/risa-assessments";
import { requireAssessmentStaff } from "@/lib/risa-assessment-access";

const fields = [
  "title",
  "period",
  "plan_id",
  "assessment_id",
  "bank_id",
  "question_id",
  "kind",
  "weight",
  "instructions",
  "opens_at",
  "closes_at",
  "topic",
  "difficulty",
  "learning_outcome",
  "prompt",
  "marking_guidance",
  "points",
];

export async function authorAssessmentAction(form: FormData) {
  const courseId = String(form.get("courseId") ?? "");
  const { token } = await requireAssessmentStaff(courseId);
  const action = String(form.get("operation") ?? "");
  const payload = Object.fromEntries(
    fields.flatMap((key) => {
      const value = form.get(key);
      return typeof value === "string" ? [[key, value]] : [];
    }),
  );
  const saved = await authorAssessment(token, courseId, { action, payload });
  const path = "/lecturers/" + courseId + "/assessments";
  revalidatePath(path);
  redirect(path + "?result=" + (saved ? "saved" : "failed"));
}
