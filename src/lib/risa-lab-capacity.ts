import { requestStudentBackend } from "./student-auth-api";

async function changeSlot(
  token: string,
  lease: string,
  release: boolean,
): Promise<boolean> {
  const response = await requestStudentBackend(
    token,
    "/rest/v1/rpc/risa_change_lab_slot",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_lease: lease, p_release: release }),
    },
  );
  if (!response?.ok) {
    return false;
  }
  try {
    return (await response.json()) === true;
  } catch {
    return false;
  }
}

export function reserveLabSlot(token: string, lease: string) {
  return changeSlot(token, lease, false);
}

export function releaseLabSlot(token: string, lease: string) {
  return changeSlot(token, lease, true);
}
