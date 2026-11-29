"use client";

export function PrintTranscript() {
  return (
    <button
      onClick={() => window.print()}
      className="rounded-lg bg-[#286518] px-4 py-2 font-bold text-white print:hidden"
    >
      Print academic record
    </button>
  );
}
