"use client";

import { useState } from "react";
import { he } from "@/i18n/he";
import { downloadBook } from "@/lib/data";

const t = he.offline;

/** "שמירה לשימוש בלי אינטרנט": keeps the whole book on this device. */
export function OfflineButton() {
  const [state, setState] = useState<
    | { status: "idle" }
    | { status: "busy"; done: number; total: number }
    | { status: "done"; total: number }
    | { status: "failed" }
  >({ status: "idle" });

  async function run() {
    setState({ status: "busy", done: 0, total: 0 });
    try {
      const total = await downloadBook((done, total) => setState({ status: "busy", done, total }));
      setState({ status: "done", total });
    } catch {
      setState({ status: "failed" });
    }
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={state.status === "busy"}
        onClick={run}
        className="press flex h-11 items-center px-3 text-sm font-semibold text-accent disabled:opacity-60"
      >
        {state.status === "busy" ? t.busy(state.done, state.total) : t.save}
      </button>
      {state.status === "done" && (
        <span role="status" className="text-sm text-green-800">
          {t.saved(state.total)}
        </span>
      )}
      {state.status === "failed" && (
        <span role="alert" className="text-sm text-red-700">
          {t.failed}
        </span>
      )}
    </div>
  );
}
