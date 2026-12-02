"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { LinkCheckSection } from "@/components/book/LinkCheckSection";
import { KitchenSection } from "@/components/book/KitchenSection";
import { ConfirmButton } from "@/components/ConfirmButton";
import { he } from "@/i18n/he";
import { getCurrentBook, type CurrentBook } from "@/lib/data/book";
import { bookMembers, removeMember, setMemberAccess, type BookMember } from "@/lib/data/books";
import { exportBook, restoreBackup } from "@/lib/data/export";
import { isDemo } from "@/lib/demo";
import { backupFileName, parseBackup, printableHtml, type Backup } from "@/lib/export";

type Loaded = { book: CurrentBook; members: BookMember[] };

const date = (iso: string) => new Date(iso).toLocaleDateString("he-IL");
const button =
  "press flex h-12 flex-1 items-center justify-center rounded-full px-4 text-base font-semibold disabled:opacity-60";

/**
 * The owner's book settings: who sees the book (role, since when, take
 * someone out), the full export (a backup file and a printable book), and
 * restoring a backup into this book.
 */
export function BookScreen() {
  const [loaded, setLoaded] = useState<Loaded | "error" | "none" | null>(null);

  useEffect(() => {
    if (isDemo) return;
    let live = true;
    (async () => {
      const book = await getCurrentBook();
      if (!book) return "none" as const;
      return { book, members: book.role === "owner" ? await bookMembers(book.id) : [] };
    })().then(
      (l) => live && setLoaded(l),
      () => live && setLoaded("error"),
    );
    return () => {
      live = false;
    };
  }, []);

  if (isDemo) return <Notice text={he.importer.demo} />;
  if (loaded === null) return <p className="py-16 text-center text-muted">{he.common.loading}</p>;
  if (loaded === "error") return <Notice text={he.common.loadFailed} />;
  if (loaded === "none") return <Notice text={he.importer.noBook} />;
  if (loaded.book.role !== "owner") return <Notice text={he.bookSettings.ownerOnly} />;
  return <Settings book={loaded.book} initialMembers={loaded.members} />;
}

function Notice({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-3xl font-bold">{he.bookSettings.title}</h1>
      <p className="text-muted">{text}</p>
    </div>
  );
}

function Settings({ book, initialMembers }: { book: CurrentBook; initialMembers: BookMember[] }) {
  const [members, setMembers] = useState(initialMembers);
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();

  async function remove(m: BookMember) {
    setError(undefined);
    try {
      await removeMember(book.id, m.userId);
      setMembers((list) => list.filter((x) => x.userId !== m.userId));
      setNote(he.bookSettings.removed(m.name || m.email || ""));
    } catch {
      setError(he.books.errors.default);
    }
  }

  async function changeAccess(m: BookMember, access: "viewer" | "contributor" | "trusted") {
    setError(undefined);
    try {
      await setMemberAccess(book.id, m.userId, access);
      setMembers((list) =>
        list.map((x) =>
          x.userId === m.userId
            ? {
                ...x,
                role: access === "viewer" ? "viewer" : "contributor",
                canPublish: access === "trusted",
              }
            : x,
        ),
      );
    } catch {
      setError(he.books.errors.default);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold">{he.bookSettings.title}</h1>
        <p className="text-lg text-muted">{book.name}</p>
      </header>

      <section aria-labelledby="who" className="flex flex-col gap-3">
        <h2 id="who" className="text-xl font-bold">
          {he.bookSettings.whoTitle}
        </h2>
        <ul className="flex flex-col divide-y divide-rule rounded-2xl bg-white ring-1 ring-rule">
          <li className="flex items-center gap-3 px-4 py-3">
            <span className="flex-1 font-medium">{he.bookSettings.you}</span>
            <span className="text-sm text-muted">{he.bookSettings.roles.owner}</span>
          </li>
          {members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 px-4 py-3 text-sm">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-base font-medium">{m.name || m.email}</span>
                {m.name && m.email && (
                  <span className="truncate text-muted" dir="ltr">
                    {m.email}
                  </span>
                )}
                <span className="text-muted">
                  {he.bookSettings.roles[m.role]} · {he.bookSettings.joined(date(m.joinedAt))}
                </span>
                <select
                  aria-label={he.bookSettings.accessLabel(m.name || m.email || "")}
                  value={m.role === "viewer" ? "viewer" : m.canPublish ? "trusted" : "contributor"}
                  onChange={(e) =>
                    changeAccess(m, e.target.value as "viewer" | "contributor" | "trusted")
                  }
                  className="mt-1 h-11 rounded-xl bg-white px-2 text-base ring-1 ring-rule"
                >
                  <option value="viewer">{he.bookSettings.access.viewer}</option>
                  <option value="contributor">{he.bookSettings.access.contributor}</option>
                  <option value="trusted">{he.bookSettings.access.trusted}</option>
                </select>
              </div>
              <ConfirmButton
                label={he.bookSettings.remove}
                confirm={he.bookSettings.removeConfirm}
                onConfirm={() => remove(m)}
                className="press h-11 shrink-0 px-2 font-semibold text-red-700"
              />
            </li>
          ))}
        </ul>
        {members.length === 0 && <p className="text-sm text-muted">{he.bookSettings.nobody}</p>}
        <Link
          href="/inbox"
          className="press flex h-11 w-fit items-center text-base font-semibold text-accent"
        >
          {he.bookSettings.inbox}
        </Link>
        <Link
          href="/share"
          className="press flex h-11 w-fit items-center text-base font-semibold text-accent"
        >
          {he.bookSettings.invite}
        </Link>
        {note && (
          <p role="status" className="text-sm font-medium text-green-800">
            {note}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}
      </section>

      <KitchenSection bookId={book.id} />

      <LinkCheckSection bookId={book.id} />

      <ExportSection book={book} />
      <RestoreSection book={book} />
    </div>
  );
}

function download(content: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function ExportSection({ book }: { book: CurrentBook }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();

  async function run(kind: "json" | "print") {
    setBusy(true);
    setError(undefined);
    setNote(undefined);
    // Opened now, while the tap still counts, or the browser blocks it.
    const win = kind === "print" ? window.open("", "_blank") : null;
    try {
      const backup = await exportBook(book);
      if (kind === "json") {
        download(JSON.stringify(backup, null, 2), "application/json", backupFileName(book.name));
      } else {
        const html = printableHtml(backup, he.bookSettings.print);
        if (win) {
          win.document.open();
          win.document.write(html);
          win.document.close();
        } else download(html, "text/html", backupFileName(book.name, new Date(), "html"));
      }
      setNote(he.bookSettings.exported(backup.recipes.length));
    } catch {
      win?.close();
      setError(he.bookSettings.exportFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="export" className="flex flex-col gap-3">
      <h2 id="export" className="text-xl font-bold">
        {he.bookSettings.exportTitle}
      </h2>
      <p className="text-sm text-muted">{he.bookSettings.exportHint}</p>
      <div className="flex gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => run("json")}
          className={`${button} bg-accent text-white`}
        >
          {busy ? he.bookSettings.exporting : he.bookSettings.exportJson}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => run("print")}
          className={`${button} bg-white ring-1 ring-rule`}
        >
          {he.bookSettings.exportPrint}
        </button>
      </div>
      {note && (
        <p role="status" className="text-sm font-medium text-green-800">
          {note}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}

function RestoreSection({ book }: { book: CurrentBook }) {
  const [backup, setBackup] = useState<Backup | null>(null);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    setNote(undefined);
    setError(undefined);
    const file = e.target.files?.[0];
    if (!file) return;
    const parsed = parseBackup(await file.text());
    setBackup(parsed);
    if (!parsed) setError(he.bookSettings.notBackup);
  }

  async function restore() {
    if (!backup) return;
    setError(undefined);
    setProgress([0, backup.recipes.length]);
    try {
      const done = await restoreBackup(book, backup, (d, t) => setProgress([d, t]));
      setNote(he.bookSettings.restored(done.recipes, done.photos));
      setBackup(null);
      if (input.current) input.current.value = "";
    } catch {
      setError(he.bookSettings.restoreFailed);
    } finally {
      setProgress(null);
    }
  }

  return (
    <section aria-labelledby="restore" className="flex flex-col gap-3">
      <h2 id="restore" className="text-xl font-bold">
        {he.bookSettings.restoreTitle}
      </h2>
      <p className="text-sm text-muted">{he.bookSettings.restoreHint}</p>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{he.bookSettings.restoreFile}</span>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          onChange={choose}
          disabled={!!progress}
          className="text-sm file:me-3 file:h-11 file:rounded-full file:border-0 file:bg-white file:px-4 file:font-semibold file:ring-1 file:ring-rule"
        />
      </label>
      {backup && (
        <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-rule">
          <p>{he.bookSettings.restoreAsk(backup.recipes.length, book.name)}</p>
          <button
            type="button"
            onClick={restore}
            disabled={!!progress}
            className={`${button} bg-accent text-white`}
          >
            {progress ? he.bookSettings.restoring(...progress) : he.bookSettings.restore}
          </button>
        </div>
      )}
      {note && (
        <p role="status" className="text-sm font-medium text-green-800">
          {note}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
