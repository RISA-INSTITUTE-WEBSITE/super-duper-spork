"use server";

import { notFound, redirect } from "next/navigation";
import { requireAssessmentStaff } from "@/lib/risa-assessment-access";
import { uuidPattern } from "@/lib/risa-course-curriculum";
import {
  configureGrading,
  parseRubric,
  saveManualMark,
} from "@/lib/risa-assessment-grading";

function field(form: FormData, name: string) {
  return String(form.get(name) ?? "");
}

async function gradingContext(form: FormData) {
  const courseId = field(form, "courseId");
  const assessmentId = field(form, "assessmentId");
  const { token } = await requireAssessmentStaff(courseId);
  if (!uuidPattern.test(assessmentId)) {
    notFound();
  }
  return {
    token,
    courseId,
    assessmentId,
    path: "/lecturers/" + courseId + "/assessments/" + assessmentId + "/grading",
  };
}

export async function configureDurationAction(form: FormData) {
  const ctx = await gradingContext(form);
  const saved = await configureGrading(ctx.token, ctx.courseId, {
    action: "duration",
    payload: { assessment_id: ctx.assessmentId, minutes: field(form, "minutes") },
  });
  redirect(ctx.path + "?result=" + (saved ? "saved" : "failed"));
}

export async function configureRuleAction(form: FormData) {
  const ctx = await gradingContext(form);
  let saved = false;
  try {
    saved = await configureGrading(ctx.token, ctx.courseId, {
      action: "rule",
      payload: {
        assessment_id: ctx.assessmentId,
        question_id: field(form, "questionId"),
        mode: field(form, "mode"),
        expected: field(form, "expected"),
        tolerance: field(form, "tolerance"),
        rubric: parseRubric(field(form, "rubric")),
      },
    });
  } catch {
    saved = false;
  }
  redirect(ctx.path + "?result=" + (saved ? "saved" : "failed"));
}

export async function manualMarkAction(form: FormData) {
  const ctx = await gradingContext(form);
  const submissionId = field(form, "submissionId");
  const scores = Object.fromEntries(
    Array.from(form.entries()).flatMap(([key, value]) =>
      key.startsWith("criterion_") && typeof value === "string" && value.trim() !== ""
        ? [[key.slice(10), Number(value)]]
        : [],
    ),
  );
  const saved = await saveManualMark(ctx.token, {
    submissionId,
    questionId: field(form, "questionId"),
    scores,
    feedback: field(form, "feedback"),
  });
  redirect(
    ctx.path +
      "?submission=" +
      encodeURIComponent(submissionId) +
      "&result=" +
      (saved ? "saved" : "failed"),
  );
}
