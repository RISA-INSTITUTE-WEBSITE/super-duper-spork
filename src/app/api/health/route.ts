export const dynamic = "force-dynamic";

/** Public liveness only: no credentials, user data, dependency status or version. */
export function GET() {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
