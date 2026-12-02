"use client";

import { useState } from "react";
import { he } from "@/i18n/he";
import { checkSourceLinks, type LinkCheck } from "@/lib/data/links";

const t = he.links;

/** The owner's "בדיקת קישורי מקור": which source pages no longer open. */
export function LinkCheckSection({ bookId }: { bookId: string }) {
  const [state, setState] = useState<
    | { status: "idle" }
    | { status: "busy"; total: LinkCheck }
    | { status: "done"; total: LinkCheck }
    | { status: "failed" }
  >({ status: "idle" });

  async function run() {
    setState({ status: "busy", total: { checked: 0, broken: 0 } });
    try {
      const total = await checkSourceLinks(bookId, (total) => setState({ status: "busy", total }));
      setState({ status: "done", total });
    } catch {
      setState({ status: "failed" });
    }
  }

  return (
    <section aria-labelledby="links" className="flex flex-col gap-3">
      <h2 id="links" className="text-xl font-bold">
        {t.title}
      </h2>
      <p className="text-sm text-muted">{t.hint}</p>
      <button
        type="button"
        disabled={state.status === "busy"}
        onClick={run}
        className="press flex h-11 w-fit items-center rounded-full bg-white px-5 text-base font-semibold text-accent ring-1 ring-rule disabled:opacity-60"
      >
        {state.status === "busy" ? t.busy(state.total.checked) : t.run}
      </button>
      {state.status === "done" && (
        <p role="status" className="text-sm font-medium">
          {state.total.checked === 0
            ? t.nothing
            : state.total.broken === 0
              ? t.allFine(state.total.checked)
              : t.someBroken(state.total.checked, state.total.broken)}
        </p>
      )}
      {state.status === "failed" && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {t.failed}
        </p>
      )}
    </section>
  );
}
