"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { he } from "@/i18n/he";
import { getCurrentBook, type CurrentBook } from "@/lib/data/book";
import {
  approve,
  approveAsVersion,
  approvedTitles,
  listSubmissions,
  loadBody,
  reject,
  removeIngredient,
  removeStep,
  resubmit,
  saveIngredient,
  saveStep,
  saveTitle,
  type Submission,
  type SubmissionBody,
} from "@/lib/data/inbox";
import { acceptProposal, declineProposal, listProposals, type Proposal } from "@/lib/data/versions";

const t = he.inbox;
const btn = "press flex h-11 items-center rounded-full px-4 text-sm font-semibold ring-1 ring-rule";
const field = "w-full rounded-xl bg-white px-3 py-2 text-base ring-1 ring-rule";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; book: CurrentBook; items: Submission[]; proposals: Proposal[] };

/**
 * The approval inbox (PRD §13.2). The owner approves, edits and approves,
 * approves as a version of an existing recipe, or rejects with a note. A
 * contributor sees their own submissions here, with the reason for a
 * rejection, and can fix and send one again.
 */
export function InboxScreen() {
  const [state, setState] = useState<State>({ status: "loading" });

  const [round, setRound] = useState(0);
  const load = useCallback(async () => setRound((n) => n + 1), []);

  useEffect(() => {
    let live = true;
    (async (): Promise<State> => {
      const book = await getCurrentBook();
      if (!book || book.role === "viewer") return { status: "error" };
      return {
        status: "ready",
        book,
        items: await listSubmissions(book.id, book.role === "owner"),
        // Only the owner has proposals to answer (and a book without the column yet has none).
        proposals: book.role === "owner" ? await listProposals(book.id).catch(() => []) : [],
      };
    })().then(
      (next) => live && setState(next),
      () => live && setState({ status: "error" }),
    );
    return () => {
      live = false;
    };
  }, [round]);

  if (state.status === "loading")
    return <p className="py-16 text-center text-muted">{he.common.loading}</p>;
  if (state.status === "error")
    return <p className="py-16 text-center text-muted">{he.common.loadFailed}</p>;

  const { book, items, proposals } = state;
  const owner = book.role === "owner";
  const pending = items.filter((i) => i.status === "pending");
  const rejected = items.filter((i) => i.status === "rejected");

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <Link
          href={owner ? "/book" : "/"}
          className="press flex h-11 w-fit items-center text-sm text-muted"
        >
          {he.recipe.back}
        </Link>
        <h1 className="text-3xl font-bold">{t.title}</h1>
        <p className="text-muted">{owner ? t.ownerHint : t.mineHint}</p>
      </header>

      {items.length === 0 && proposals.length === 0 && <p className="text-muted">{t.empty}</p>}

      {proposals.length > 0 && (
        <section aria-labelledby="proposals" className="flex flex-col gap-3">
          <h2 id="proposals" className="text-xl font-bold">
            {t.proposals} · {proposals.length}
          </h2>
          <ul className="flex flex-col gap-3">
            {proposals.map((p) => (
              <ProposalCard key={p.id} proposal={p} onDone={load} />
            ))}
          </ul>
        </section>
      )}

      {pending.length > 0 && (
        <section aria-labelledby="pending" className="flex flex-col gap-3">
          <h2 id="pending" className="text-xl font-bold">
            {t.pending} · {pending.length}
          </h2>
          <ul className="flex flex-col gap-3">
            {pending.map((s) => (
              <Card key={s.id} item={s} book={book} owner={owner} onDone={load} />
            ))}
          </ul>
        </section>
      )}

      {rejected.length > 0 && (
        <section aria-labelledby="rejected" className="flex flex-col gap-3">
          <h2 id="rejected" className="text-xl font-bold">
            {t.rejected} · {rejected.length}
          </h2>
          <ul className="flex flex-col gap-3">
            {rejected.map((s) => (
              <Card key={s.id} item={s} book={book} owner={owner} onDone={load} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** A version someone proposed: accept it as a version, or decline with a note. */
function ProposalCard({ proposal, onDone }: { proposal: Proposal; onDone: () => Promise<void> }) {
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(false);
    try {
      await action();
      await onDone();
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-rule">
      <div className="flex flex-col gap-0.5">
        <p className="text-lg font-semibold">{proposal.name}</p>
        <Link
          href={`/recipe?id=${proposal.recipeId}`}
          className="text-sm text-muted underline-offset-4 hover:underline"
        >
          {t.proposalOn(proposal.recipeTitle)}
        </Link>
        <p className="text-sm text-muted">
          {[
            proposal.author ? t.from(proposal.author) : null,
            t.proposalSize(proposal.ingredients, proposal.steps),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => acceptProposal(proposal.id))}
          className={`${btn} bg-accent text-white`}
        >
          {t.accept}
        </button>
        <button
          type="button"
          onClick={() => setDeclining((v) => !v)}
          className={`${btn} bg-white text-red-700`}
        >
          {t.decline}
        </button>
      </div>
      {declining && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t.declineNote}
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={1000}
              className={field}
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => declineProposal(proposal.id, note))}
            className={`${btn} w-fit bg-white text-red-700`}
          >
            {t.declineSend}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t.failed}
        </p>
      )}
    </li>
  );
}

type Panel = null | "edit" | "reject" | "version";

function Card({
  item,
  book,
  owner,
  onDone,
}: {
  item: Submission;
  book: CurrentBook;
  owner: boolean;
  onDone: () => Promise<void>;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(false);
    try {
      await action();
      await onDone();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const toggle = (p: Exclude<Panel, null>) => setPanel(panel === p ? null : p);

  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-rule">
      <div className="flex flex-col gap-0.5">
        <Link
          href={`/recipe?id=${item.id}`}
          className="text-lg font-semibold underline-offset-4 hover:underline"
        >
          {item.title}
        </Link>
        <p className="text-sm text-muted">
          {[owner && item.author ? t.from(item.author) : null, item.sourceName]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {item.status === "rejected" && (
          <p className="text-sm font-medium text-red-700">
            {item.reviewNote ? t.rejectedNote(item.reviewNote) : t.rejectedNoNote}
            {!owner && <span className="font-normal text-muted"> {t.rejectedKeep}</span>}
          </p>
        )}
        {item.status === "pending" && !owner && <p className="text-sm text-muted">{t.waiting}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        {owner && item.status === "pending" && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => approve(item.id))}
              className={`${btn} bg-accent text-white`}
            >
              {t.approve}
            </button>
            <button type="button" onClick={() => toggle("edit")} className={`${btn} bg-white`}>
              {t.editApprove}
            </button>
            <button type="button" onClick={() => toggle("version")} className={`${btn} bg-white`}>
              {t.asVersion}
            </button>
            <button
              type="button"
              onClick={() => toggle("reject")}
              className={`${btn} bg-white text-red-700`}
            >
              {t.reject}
            </button>
          </>
        )}
        {!owner && (
          <button type="button" onClick={() => toggle("edit")} className={`${btn} bg-white`}>
            {t.fix}
          </button>
        )}
      </div>

      {panel === "reject" && (
        <RejectPanel busy={busy} onSend={(note) => run(() => reject(item.id, note))} />
      )}
      {panel === "version" && (
        <VersionPanel
          bookId={book.id}
          excludeId={item.id}
          busy={busy}
          onPick={(target) => run(() => approveAsVersion(item.id, target))}
        />
      )}
      {panel === "edit" && (
        <EditPanel
          item={item}
          owner={owner}
          busy={busy}
          onFinish={() => run(() => (owner ? approve(item.id) : resubmit(item.id)))}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t.failed}
        </p>
      )}
    </li>
  );
}

function RejectPanel({ busy, onSend }: { busy: boolean; onSend: (note: string) => void }) {
  const [note, setNote] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t.rejectNote}
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={1000}
          className={field}
        />
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={() => onSend(note)}
        className={`${btn} w-fit bg-white text-red-700`}
      >
        {t.rejectSend}
      </button>
    </div>
  );
}

function VersionPanel({
  bookId,
  excludeId,
  busy,
  onPick,
}: {
  bookId: string;
  excludeId: string;
  busy: boolean;
  onPick: (targetId: string) => void;
}) {
  const [options, setOptions] = useState<{ id: string; title: string }[]>([]);
  const [target, setTarget] = useState("");
  useEffect(() => {
    approvedTitles(bookId).then(
      (r) => setOptions(r.filter((x) => x.id !== excludeId)),
      () => {},
    );
  }, [bookId, excludeId]);
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t.pickTarget}
        <select value={target} onChange={(e) => setTarget(e.target.value)} className={field}>
          <option value="">{t.pickTargetPlaceholder}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={busy || !target}
        onClick={() => onPick(target)}
        className={`${btn} w-fit bg-accent text-white disabled:opacity-50`}
      >
        {t.makeVersion}
      </button>
    </div>
  );
}

/** Line-by-line edit of a submission; each line saves when you leave it. */
function EditPanel({
  item,
  owner,
  busy,
  onFinish,
}: {
  item: Submission;
  owner: boolean;
  busy: boolean;
  onFinish: () => void;
}) {
  const [body, setBody] = useState<SubmissionBody | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    loadBody(item.id).then(setBody, () => setFailed(true));
  }, [item.id]);

  async function save(action: () => Promise<void>, after?: () => void) {
    setFailed(false);
    try {
      await action();
      after?.();
    } catch {
      setFailed(true);
    }
  }

  if (!body) return <p className="text-sm text-muted">{failed ? t.failed : he.common.loading}</p>;

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t.titleLabel}
        <input
          defaultValue={item.title}
          maxLength={200}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== item.title) void save(() => saveTitle(item.id, v));
          }}
          className={field}
        />
      </label>
      <h3 className="font-bold">{t.ingredients}</h3>
      <ul className="flex flex-col gap-2">
        {body.ingredients.map((i, n) => (
          <li key={i.id} className="flex items-center gap-2">
            <input
              aria-label={t.ingredient(n + 1)}
              defaultValue={i.text}
              maxLength={500}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== i.text) void save(() => saveIngredient(i.id, v));
              }}
              className={field}
            />
            <button
              type="button"
              aria-label={`${t.removeLine}: ${i.text}`}
              onClick={() =>
                save(
                  () => removeIngredient(i.id),
                  () =>
                    setBody({
                      ...body,
                      ingredients: body.ingredients.filter((x) => x.id !== i.id),
                    }),
                )
              }
              className="press flex size-11 shrink-0 items-center justify-center rounded-full ring-1 ring-rule"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <h3 className="font-bold">{t.steps}</h3>
      <ol className="flex flex-col gap-2">
        {body.steps.map((s, n) => (
          <li key={s.id} className="flex items-start gap-2">
            <textarea
              aria-label={t.step(n + 1)}
              defaultValue={s.text}
              rows={3}
              maxLength={2000}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== s.text) void save(() => saveStep(s.id, v));
              }}
              className={field}
            />
            <button
              type="button"
              aria-label={`${t.removeLine}: ${t.step(n + 1)}`}
              onClick={() =>
                save(
                  () => removeStep(s.id),
                  () => setBody({ ...body, steps: body.steps.filter((x) => x.id !== s.id) }),
                )
              }
              className="press flex size-11 shrink-0 items-center justify-center rounded-full ring-1 ring-rule"
            >
              ×
            </button>
          </li>
        ))}
      </ol>
      {failed && (
        <p role="alert" className="text-sm text-red-700">
          {t.failed}
        </p>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={onFinish}
        className={`${btn} w-fit bg-accent text-white`}
      >
        {owner ? t.approve : t.resend}
      </button>
    </div>
  );
}
