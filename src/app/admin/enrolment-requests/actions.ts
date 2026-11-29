"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { reviewCourseEnrolmentRequest } from "@/lib/risa-course-enrolment";
import { uuidPattern } from "@/lib/risa-course-curriculum";
import { requireAdminSession } from "@/lib/risa-staff-session";

type Decision = {
  courseId: string;
  studentId: string;
  decision: "approved" | "declined";
};

function readDecision(formData: FormData): Decision | null {
  const courseId = String(formData.get("courseId") ?? "");
  const studentId = String(formData.get("studentId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!uuidPattern.test(courseId) || !uuidPattern.test(studentId)) {
    return null;
  }
  if (decision !== "approved" && decision !== "declined") {
    return null;
  }
  return { courseId, studentId, decision };
}

export async function reviewEnrolmentAction(formData: FormData): Promise<void> {
  const { token } = await requireAdminSession();
  const selection = readDecision(formData);
  if (!selection) {
    redirect("/admin/enrolment-requests?result=invalid");
  }

  const result = await reviewCourseEnrolmentRequest(token, selection);
  if (!result) {
    redirect("/admin/enrolment-requests?result=failed");
  }
  revalidatePath("/admin/enrolment-requests");
  revalidatePath("/students/dashboard");
  revalidatePath("/students/courses/" + selection.courseId);
  redirect("/admin/enrolment-requests?result=" + selection.decision);
}
