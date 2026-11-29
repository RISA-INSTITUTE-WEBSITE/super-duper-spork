"use client";

import { useEffect, useState } from "react";
import { secondsRemaining } from "@/lib/risa-assessment-time";

export function AssessmentCountdown({ deadline }: { deadline: string }) {
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    function update() {
      setRemaining(secondsRemaining(deadline, Date.now()));
    }
    update();
    const handle = window.setInterval(update, 1000);
    return () => window.clearInterval(handle);
  }, [deadline]);
  return (
    <p role="timer" className="rounded-lg bg-amber-50 p-3 font-semibold text-amber-900">
      {remaining === null
        ? "Checking time…"
        : Math.floor(remaining / 60) +
          ":" +
          String(remaining % 60).padStart(2, "0") +
          " remaining"}
    </p>
  );
}
