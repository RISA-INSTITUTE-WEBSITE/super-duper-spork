"use client";

import { useState } from "react";
import {
  listSqlRevisions,
  loadSqlRevision,
} from "@/app/workspace/sql-named-project-actions";
import type { SqlEngine } from "@/lib/risa-sql-ide";
import { sqlButton } from "./risa-sql-studio-tools";

type Revision = { id: number; name: string; saved_at: string };
type Props = {
  engine: SqlEngine;
  slot: number;
  disabled: boolean;
  onLoad: (dump: string, name: string) => void;
};

export function SqlRevisionHistory({ engine, slot, disabled, onLoad }: Props) {
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function refresh() {
    setBusy(true);
    try {
      const result = await listSqlRevisions(engine, slot);
      setRevisions(result.revisions ?? []);
      setMessage(result.error ?? "Previous versions loaded.");
    } catch {
      setMessage("Revision history could not be read.");
    } finally {
      setBusy(false);
    }
  }
  async function load(id: number) {
    setBusy(true);
    try {
      const result = await loadSqlRevision(engine, slot, id);
      if (result.dump && result.name) {
        onLoad(result.dump, result.name);
        setMessage("Revision staged. Use Apply loaded backup to restore.");
      } else {
        setMessage(result.error ?? "Revision unavailable.");
      }
    } catch {
      setMessage("Revision could not be loaded.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="border-t border-slate-200 pt-2">
      <summary className="text-sm font-semibold">Cloud version history</summary>
      <button
        type="button"
        className={sqlButton}
        disabled={disabled || busy}
        onClick={() => void refresh()}
      >
        Refresh versions
      </button>
      <ul className="space-y-1 mt-2">
        {revisions.map((item) => (
          <li key={item.id} className="text-xs">
            <button
              type="button"
              className={sqlButton}
              disabled={disabled || busy}
              onClick={() => void load(item.id)}
            >
              {item.name} · {item.saved_at}
            </button>
          </li>
        ))}
      </ul>
      <p role="status" className="text-xs">
        {message}
      </p>
    </details>
  );
}
