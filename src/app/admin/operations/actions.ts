"use server";

import { redirect } from "next/navigation";

import { requireAdminSession } from "@/lib/risa-staff-session";
import {
  changeRisaPassword,
  discardPendingAuthenticator,
  getStudentIdentity,
  signInStudentWithAuth,
  revokeRisaProofSession,
  enrollRisaAuthenticator,
  listRisaAuthFactors,
  revokeRisaAllSessions,
  verifyRisaAuthenticator,
} from "@/lib/student-auth-api";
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
  if (
    factors.some((factor) => factor.status === "verified") &&
    verifiedTokenAssurance(token, identity.id) !== "aal2"
  ) {
    return { error: "Verify an existing authenticator before adding another." };
  }
  const enrolled = await enrollRisaAuthenticator(token);
  return (
    enrolled ?? { error: "Enrollment unavailable. Check the Auth provider settings." }
  );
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

export async function removePendingAuthenticator(form: FormData) {
  const { token } = await requireAdminSession();
  const factor = form.get("factor");
  if (typeof factor !== "string" || !(await discardPendingAuthenticator(token, factor))) {
    redirect("/admin/operations?error=verification");
  }
  redirect("/admin/operations");
}

function validPasswordChange(form: FormData) {
  const current = form.get("current");
  const password = form.get("password");
  const confirm = form.get("confirmPassword");
  if (
    typeof current !== "string" ||
    !current ||
    current.length > 256 ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128 ||
    password !== confirm ||
    current === password
  ) {
    return null;
  }
  return { current, password };
}

async function verifyCurrentPassword(
  identity: { id: string; email: string },
  password: string,
) {
  const proof = await signInStudentWithAuth(identity.email, password);
  if (!proof) {
    redirect("/admin/operations?error=password");
  }
  const verified = await getStudentIdentity(proof.access_token);
  const proofRevoked = await revokeRisaProofSession(proof.access_token);
  if (verified?.id !== identity.id || !proofRevoked) {
    redirect("/admin/operations?error=password");
  }
}

export async function rotateAdminPassword(form: FormData) {
  const { token, identity } = await requireAdminSession();
  const input = validPasswordChange(form);
  const factors = await listRisaAuthFactors(token);
  if (!input || factors === null) {
    redirect("/admin/operations?error=password");
  }
  if (
    factors.some((factor) => factor.status === "verified") &&
    verifiedTokenAssurance(token, identity.id) !== "aal2"
  ) {
    redirect("/admin/operations?error=verification");
  }
  await verifyCurrentPassword(identity, input.current);
  // The original bearer preserves any provider-verified second factor.
  if (!(await changeRisaPassword(token, input.password))) {
    redirect("/admin/operations?error=password");
  }
  const revoked = await revokeRisaAllSessions(token);
  await clearStudentSession();
  redirect(
    revoked
      ? "/students/login?status=signed-out"
      : "/students/login?status=password-changed-review-sessions",
  );
}
