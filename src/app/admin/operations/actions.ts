"use server";

import { redirect } from "next/navigation";

import { requireAdminSession } from "@/lib/risa-staff-session";
import { enrollRisaAuthenticator, listRisaAuthFactors, revokeRisaAllSessions, verifyRisaAuthenticator } from "@/lib/student-auth-api";
import { clearStudentSession, saveStudentSession } from "@/lib/student-session";
import { verifiedTokenAssurance } from "@/lib/risa-operational-readiness";

export type EnrollmentState = { error?: string; id?: string; secret?: string };

export async function beginAuthenticator(
  _state: EnrollmentState,
  form: FormData,
): Promise<EnrollmentState> {
  const { token, identity } = await requireAdminSession();
  if (form.get("confirm") !== "on") {
    return { error: "Confirm that you have an authenticator app available." };
  }
  const factors = await listRisaAuthFactors(token);
  if (factors === null) {
    return { error: "Could not verify existing authenticator factors." };
  }
  if (factors.some((factor) => factor.status === "verified") && verifiedTokenAssurance(token, identity.id) !== "aal2") {
    return { error: "Verify an existing authenticator before adding another." };
  }
  const enrolled = await enrollRisaAuthenticator(token);
  return enrolled ?? { error: "Enrollment unavailable. Check the Auth provider settings." };
}

export async function completeAuthenticator(form: FormData) {
  const { token, identity } = await requireAdminSession();
  const factor = form.get("factor");
  const code = form.get("code");
  if (typeof factor !== "string" || typeof code !== "string") {
    redirect("/admin/operations?error=verification");
  }
  const factors = await listRisaAuthFactors(token);
  if (!factors?.some((item) => item.id === factor && item.type === "totp")) {
    redirect("/admin/operations?error=verification");
  }
  const session = await verifyRisaAuthenticator(token, factor, code.trim());
  if (!session || verifiedTokenAssurance(session.access_token, identity.id) !== "aal2") {
    redirect("/admin/operations?error=verification");
  }
  await saveStudentSession(session);
  redirect("/admin/operations?status=verified");
}

export async function signOutAllAdminSessions(form: FormData) {
  const { token } = await requireAdminSession();
  if (form.get("confirm") !== "on") {
    redirect("/admin/operations?error=confirmation");
  }
  if (!(await revokeRisaAllSessions(token))) {
    redirect("/admin/operations?error=revocation");
  }
  await clearStudentSession();
  redirect("/students/login?status=signed-out");
}
