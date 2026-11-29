import { type NextRequest, NextResponse } from "next/server";

import { isStudentAuthConfigured, refreshStudentSession } from "@/lib/student-auth-api";
import { contentSecurityPolicy, newCspNonce } from "@/lib/risa-security-policy";
import { findPhysicsPathway } from "@/lib/risa-physics-pathways";
import {
  isStudentCsrfToken,
  newStudentCsrfToken,
  studentCsrfCookieName,
  studentCsrfCookieOptions,
} from "@/lib/student-csrf";
import {
  clearStudentSessionOnResponse,
  saveStudentSessionOnResponse,
  sessionCookieValues,
  studentCookieNames,
} from "@/lib/student-session";

/** The same nonce policy must reach Next.js rendering and the browser. */
function cspResponse(request: NextRequest): NextResponse {
  const forwarded = new Headers(request.headers);
  const response = NextResponse.next({ request: { headers: forwarded } });
  const policy = forwarded.get("Content-Security-Policy");
  if (policy) {
    response.headers.set("Content-Security-Policy", policy);
  }
  return response;
}

function needsRefresh(accessToken: string | undefined, expiresAt: number): boolean {
  return (
    !accessToken || !Number.isFinite(expiresAt) || expiresAt <= Date.now() / 1000 + 90
  );
}

function needsAccountCsrfToken(request: NextRequest): boolean {
  return (
    request.method === "GET" &&
    ["/students/login", "/students/register"].includes(request.nextUrl.pathname) &&
    !isStudentCsrfToken(request.cookies.get(studentCsrfCookieName)?.value)
  );
}

async function refreshStudentSessionIfNeeded(
  request: NextRequest,
  response: NextResponse,
  csrfToken: string | null,
): Promise<NextResponse> {
  const accessToken = request.cookies.get(studentCookieNames.access)?.value;
  const refreshToken = request.cookies.get(studentCookieNames.refresh)?.value;
  const expiresAt = Number(request.cookies.get(studentCookieNames.expires)?.value ?? 0);
  if (
    !isStudentAuthConfigured() ||
    !refreshToken ||
    !needsRefresh(accessToken, expiresAt)
  ) {
    return response;
  }

  const session = await refreshStudentSession(refreshToken);
  if (!session) {
    clearStudentSessionOnResponse(response);
    return response;
  }

  const values = sessionCookieValues(session);
  request.cookies.set(studentCookieNames.access, values.access);
  request.cookies.set(studentCookieNames.refresh, values.refresh);
  request.cookies.set(studentCookieNames.expires, values.expires);

  const refreshedResponse = cspResponse(request);
  if (csrfToken) {
    refreshedResponse.cookies.set(
      studentCsrfCookieName,
      csrfToken,
      studentCsrfCookieOptions,
    );
  }
  saveStudentSessionOnResponse(refreshedResponse, session);
  return refreshedResponse;
}

/** Reject missing curriculum slugs before the global loading boundary can stream. */
function missingPhysicsPathway(pathname: string): boolean {
  const match = /^\/programmes\/physics\/pathways\/([^/]+)\/?$/.exec(pathname);
  if (!match) {
    return false;
  }
  try {
    return !findPhysicsPathway(decodeURIComponent(match[1]));
  } catch {
    return true;
  }
}

function pathwayNotFound(request: NextRequest, nonce: string): NextResponse {
  const body = [
    '<!doctype html><html lang="en"><head>',
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex"><title>Page not found | RISA</title>',
    '</head><body><main id="main-content">',
    "<p>RISA Institute of Applied Sciences · 404</p><h1>Page not found</h1>",
    "<p>This Applied Physics pathway does not exist.</p>",
    '<p><a href="/programmes/physics/pathways">All Applied Physics pathways</a></p>',
    "</main></body></html>",
  ].join("");
  return new NextResponse(request.method === "HEAD" ? null : body, {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      "Content-Security-Policy": contentSecurityPolicy(nonce),
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    },
  });
}

export async function proxy(request: NextRequest) {
  // The nonce is unique on each response and is forwarded to Next.js so
  // framework hydration scripts and inline <style> blocks get trusted nonces.
  const nonce = newCspNonce();
  if (missingPhysicsPathway(request.nextUrl.pathname)) {
    return pathwayNotFound(request, nonce);
  }
  request.headers.set("x-nonce", nonce);
  request.headers.set("Content-Security-Policy", contentSecurityPolicy(nonce));

  // Make the newly issued cookie visible to this server-rendered request.
  const csrfToken = needsAccountCsrfToken(request) ? newStudentCsrfToken() : null;
  if (csrfToken) {
    request.cookies.set(studentCsrfCookieName, csrfToken);
  }

  const response = cspResponse(request);
  if (csrfToken) {
    response.cookies.set(studentCsrfCookieName, csrfToken, studentCsrfCookieOptions);
  }
  return refreshStudentSessionIfNeeded(request, response, csrfToken);
}

// Keep the signed-in header accurate on public pages as well as protected pages.
// Static files and Next.js internals do not need authentication refresh.
export const config = {
  matcher: ["/((?!api/|_next/|.*\\..*).*)", "/programmes/physics/pathways/:code"],
};
