import Link from "next/link";
import { requireLearningSession } from "@/lib/risa-staff-session";
import { getTranscriptPage } from "@/lib/risa-assessment-integrity";
import { assessmentDate } from "@/lib/risa-assessments";
import { PrintTranscript } from "@/components/print-transcript";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Academic record",
  robots: { index: false, follow: false },
};

function offsetValue(raw?: string) {
  const n = Number(raw ?? 0);
  return Number.isInteger(n) && n >= 0 && n <= 1000000 ? n : 0;
}

export default async function TranscriptPage({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string }>;
}) {
  const { token, identity } = await requireLearningSession();
  const offset = offsetValue((await searchParams).offset);
  const results = await getTranscriptPage(token, identity.id, offset);
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-5 py-10 print:p-0"
    >
      <div className="flex flex-wrap items-center gap-4 print:hidden">
        <Link className="font-bold text-[#286518]" href="/students/results">
          ← Academic results
        </Link>
        <PrintTranscript />
      </div>
      <header className="space-y-2 border-b border-slate-300 pb-4">
        <p className="font-bold">RISA Institute of Applied Sciences</p>
        <h1 className="text-3xl font-bold">Academic record</h1>
        <p>{identity.fullName}</p>
        <p className="break-all text-sm">Learner ID: {identity.id}</p>
        <p className="text-sm">
          Released academic results only. Learner copy; not a digitally signed or
          certified institutional transcript.
        </p>
      </header>
      {results === null ? (
        <p role="alert">Academic record unavailable.</p>
      ) : (
        <>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="p-2">Plan / period</th>
                <th className="p-2">Final mark</th>
                <th className="p-2">Release date</th>
                <th className="p-2">Version</th>
              </tr>
            </thead>
            <tbody>
              {results.slice(0, 100).map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-slate-200 print:break-inside-avoid"
                >
                  <td className="p-2">
                    {item.plan_title}
                    <p className="text-xs">{item.period}</p>
                  </td>
                  <td className="p-2">{item.final_mark}%</td>
                  <td className="p-2">{assessmentDate(item.published_at)} SAST</td>
                  <td className="p-2">
                    {item.version ?? 1}
                    {item.amended_at && (
                      <p className="text-xs">
                        Corrected {assessmentDate(item.amended_at)} SAST
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {results.length === 0 && <p>No released results on this page.</p>}
          <p>
            Record page {Math.floor(offset / 100) + 1} · {Math.min(results.length, 100)}{" "}
            results{results.length > 100 ? " · More records available" : ""}
          </p>
          <nav className="flex gap-4 print:hidden">
            {offset > 0 && (
              <Link
                className="font-bold text-[#286518]"
                href={"?offset=" + Math.max(0, offset - 100)}
              >
                Previous page
              </Link>
            )}
            {results.length > 100 && (
              <Link
                className="font-bold text-[#286518]"
                href={"?offset=" + (offset + 100)}
              >
                Next page
              </Link>
            )}
          </nav>
        </>
      )}
    </main>
  );
}
