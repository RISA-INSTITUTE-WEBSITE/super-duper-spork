"use server";

import { redirect } from "next/navigation";
import { requireLearningSession } from "@/lib/risa-staff-session";
import { requestAppeal } from "@/lib/risa-assessment-integrity";

export async function appealAction(form: FormData) {
  const { token } = await requireLearningSession();
  const saved = await requestAppeal(token, {
    resultId: String(form.get("resultId") ?? ""),
    assessmentId: String(form.get("assessmentId") ?? ""),
    reason: String(form.get("reason") ?? ""),
  });
  redirect("/students/results?result=" + (saved ? "appeal_saved" : "appeal_failed"));
}
