"use client";

import { useActionState } from "react";
import {
  beginAuthenticator,
  completeAuthenticator,
} from "@/app/admin/operations/actions";

export function RisaAuthenticatorEnrollment() {
  const [state, enroll, pending] = useActionState(beginAuthenticator, {});
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      {!state.secret ? (
        <form action={enroll} className="space-y-3">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="confirm" required className="mt-1" />I have a
            trusted authenticator app and can securely store its backup.
          </label>
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-[#286518] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {pending ? "Preparing…" : "Add authenticator"}
          </button>
        </form>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">
            Enter this setup key in your authenticator app as a time-based account. Do not
            share or screenshot it.
          </p>
          <code className="block break-all rounded bg-slate-100 p-3 select-all">
            {state.secret}
          </code>
          <form action={completeAuthenticator} className="space-y-2">
            <input type="hidden" name="factor" value={state.id} />
            <label className="block text-sm">
              Authenticator code
              <input
                className="mt-1 block w-full rounded border border-slate-300 p-3"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
              />
            </label>
            <button
              className="rounded-lg bg-[#286518] px-4 py-3 font-semibold text-white"
              type="submit"
            >
              Verify and activate
            </button>
          </form>
        </div>
      )}
      <p role="status" className="text-sm text-red-700">
        {state.error}
      </p>
    </div>
  );
}
