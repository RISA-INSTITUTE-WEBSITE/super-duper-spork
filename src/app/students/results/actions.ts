"use server";

import { redirect } from "next/navigation";
import { requireLearningSession } from "@/lib/risa-staff-session";
import { requestReassessment } from "@/lib/risa-assessment-results";

export async function requestReassessmentAction(form: FormData) {
  const { token } = await requireLearningSession();
  const saved = await requestReassessment(
    token,
    String(form.get("resultId") ?? ""),
    String(form.get("reason") ?? ""),
  );
  redirect("/students/results?result=" + (saved ? "saved" : "failed"));
}
