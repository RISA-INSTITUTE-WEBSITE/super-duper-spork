import type { PublishedResult } from "@/lib/risa-assessment-results";
import type { Appeal } from "@/lib/risa-assessment-integrity";
import { appealAction } from "./appeal-actions";

export function StudentAppeal({
  item,
  appeal,
  available,
}: {
  item: PublishedResult;
  appeal?: Appeal;
  available: boolean;
}) {
  if (appeal) {
    return (
      <section className="space-y-2 rounded-lg bg-slate-50 p-4">
        <h3 className="font-bold">Mark appeal: {appeal.status}</h3>
        <p className="whitespace-pre-wrap">{appeal.reason}</p>
        {appeal.decision_note && (
          <p className="whitespace-pre-wrap">{appeal.decision_note}</p>
        )}
      </section>
    );
  }
  if (!available) {
    return <p>Appeal service unavailable.</p>;
  }
  return (
    <form
      action={appealAction}
      className="space-y-2 rounded-lg border border-slate-200 p-4"
    >
      <h3 className="font-bold">Request a mark review</h3>
      <input type="hidden" name="resultId" value={item.id} />
      <label className="block">
        Assessment component
        <select
          name="assessmentId"
          required
          className="block w-full rounded-lg border border-slate-300 p-2"
        >
          {item.components.map((component) => (
            <option value={component.id} key={component.id}>
              {component.title}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Reason and supporting evidence
        <textarea
          name="reason"
          required
          maxLength={2000}
          rows={3}
          className="block w-full rounded-lg border border-slate-300 p-2"
        />
      </label>
      <p className="text-sm">
        One component appeal per released plan in this initial workflow. The original
        result remains until an independent decision.
      </p>
      <button className="rounded-lg bg-[#286518] px-4 py-2 font-bold text-white">
        Submit mark appeal
      </button>
    </form>
  );
}
