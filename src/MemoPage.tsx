import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import Markdown from "./Markdown";
import UserBadge from "./UserBadge";
import { categoryPath, setLeaveGuard, timeAgo, useNow } from "./util";

const UNSAVED_PROMPT = "You have unsaved changes. Leave without saving?";
import { Link } from "./Link";
import { formatMarkdown } from "./format";
import RecentList from "./RecentList";

const RichEditor = lazy(() => import("./RichEditor"));
import { rememberMemo } from "./recent";
import { clearDrafts, draftsFor, onDraftsChanged, removeDraft, saveDraft, type Draft } from "./drafts";
import { loadSeen, storeSeen } from "./seen";
import Diff from "./Diff";
import { Contributors, Viewers } from "./Presence";
import { usePresence } from "./usePresence";
import CategoryIcon from "./CategoryIcon";
import { plainName } from "./categoryNames";

import type { Doc, Id } from "../convex/_generated/dataModel";
import { Centered } from "./Gate";
import { MembershipCheck, NotFound } from "./Access";

type Memo = Doc<"memos">;
type Revision = Doc<"revisions">;

export default function MemoPage({ threadId }: { threadId: string }) {
  const data = useQuery(api.memos.get, { threadId });
  if (data === undefined) return <Centered>Loading…</Centered>;
  switch (data.status) {
    case "signed_out":
      return <Centered>Please sign in.</Centered>;
    case "not_found":
      return <NotFound what="memo" />;
    case "needs_check":
      return <MembershipCheck guildId={data.guildId} />;
    case "ok":
      return (
        <MemoView
          threadId={threadId}
          memo={data.memo}
          categoryName={data.categoryName}
          categoryIcon={data.categoryIcon}
        />
      );
  }
}

function MemoView({
  threadId,
  memo,
  categoryName,
  categoryIcon,
}: {
  threadId: string;
  memo: Memo;
  categoryName: string | null;
  categoryIcon: string | null;
}) {
  const save = useMutation(api.memos.save);
  usePresence(threadId);

  useEffect(() => {
    rememberMemo(threadId, memo.title);
  }, [threadId, memo.title]);

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [baseVersion, setBaseVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  // History entry whose changes are shown instead of the memo
  const [diffOf, setDiffOf] = useState<HistoryEntry | null>(null);

  // Blocks this browser had seen before opening the memo; newer ones are highlighted.
  const [seenBase, setSeenBase] = useState(() => loadSeen(threadId));
  const [changedCount, setChangedCount] = useState(0);
  const onBlocks = useCallback(
    (blocks: string[]) => {
      storeSeen(threadId, blocks);
      setChangedCount(seenBase ? blocks.filter((b) => !seenBase.has(b)).length : 0);
    },
    [threadId, seenBase],
  );
  // Remounts the editor when its content is replaced from outside (start, restore).
  const [editorKey, setEditorKey] = useState(0);
  const [richError, setRichError] = useState<string | null>(null);

  const currentVersion = memo?.version ?? 0;
  const someoneElseSaved = editing && currentVersion !== baseVersion;

  // What the memo looked like when editing started; differences from it are unsaved changes.
  const [saved, setSaved] = useState({ title: "", content: "" });
  const dirty = editing && (title !== saved.title || content !== saved.content);

  // One editor at a time: the edit lock (see convex/locks.ts).
  const lock = useQuery(api.locks.get, { threadId });
  const acquireLock = useMutation(api.locks.acquire);
  const releaseLock = useMutation(api.locks.release);
  const now = useNow(lock ? 5_000 : null);
  const lockedBy = lock && !lock.mine && lock.expiresAt > now ? lock.name : null;

  /** Take the lock, then open the editor with the given starting text. */
  const beginEdit = useCallback(
    async (startTitle: string, startContent: string) => {
      setError(null);
      const res = await acquireLock({ threadId });
      if (!res.ok) {
        setError(`${res.name} is editing this memo right now. Try again when they're done.`);
        return;
      }
      setTitle(startTitle);
      setContent(startContent);
      setSaved({ title: memo.title, content: memo.content });
      setEditorKey((k) => k + 1);
      setRichError(null);
      setBaseVersion(memo.version);
      setEditing(true);
    },
    [acquireLock, threadId, memo],
  );
  const startEditing = useCallback(
    () => void beginEdit(memo.title, memo.content),
    [beginEdit, memo],
  );

  // Images dropped or pasted into the editor go to Convex file storage.
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);
  const imageUrl = useMutation(api.files.imageUrl);
  const uploadImage = useCallback(
    async (file: File) => {
      const postUrl = await generateUploadUrl({ threadId });
      const res = await fetch(postUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      return await imageUrl({ threadId, storageId });
    },
    [generateUploadUrl, imageUrl, threadId],
  );

  // Keep the lock alive while editing; notice if someone took it over.
  useEffect(() => {
    if (!editing) return;
    const beat = setInterval(() => {
      acquireLock({ threadId })
        .then((res) => {
          if (!res.ok) setError(`${res.name} started editing after your session expired. Copy anything you need before leaving.`);
        })
        .catch(() => {});
    }, 30_000);
    return () => {
      clearInterval(beat);
    };
  }, [editing, acquireLock, threadId]);

  // Local safety copies while there are unsaved changes: every minute, and when the page goes away.
  const draftNow = useRef<() => void>(() => {});
  useEffect(() => {
    draftNow.current = () => {
      if (dirty) saveDraft({ threadId, title, content, baseVersion });
    };
  });
  useEffect(() => {
    if (!editing) return;
    const timer = setInterval(() => draftNow.current(), 60_000);
    const onHide = () => draftNow.current();
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", onHide);
    };
  }, [editing]);

  // Leaving the page while editing frees the lock.
  useEffect(() => {
    if (!editing) return;
    return () => void releaseLock({ threadId }).catch(() => {});
  }, [editing, releaseLock, threadId]);

  const doSave = useCallback(
    async (force = false) => {
      // Nothing changed: just leave edit mode (no new version, no Discord notice).
      if (!force && title === saved.title && content === saved.content) {
        setEditing(false);
        return;
      }
      setSaving(true);
      setError(null);
      try {
        // Always save formatted markdown (aligned tables etc.). Keep the text as typed if it can't be parsed.
        let formatted = content;
        try {
          formatted = await formatMarkdown(content);
          setContent(formatted);
        } catch {
          // ignore: save unformatted
        }
        const res = (await save({
          threadId,
          title: title.trim(),
          content: formatted,
          baseVersion: force ? currentVersion : baseVersion,
        })) as { ok: boolean };
        if (res.ok) {
          setEditing(false);
          clearDrafts(threadId);
          // Don't highlight my own changes as new.
          setSeenBase(null);
        } else {
          setError("Someone else saved in the meantime. Check their changes, then save again.");
        }
      } catch (e) {
        setError(`Couldn't save: ${(e as Error).message}`);
      } finally {
        setSaving(false);
      }
    },
    [save, threadId, title, content, baseVersion, currentVersion, saved],
  );


  // Ctrl/Cmd + S to save
  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        if (!saving && !someoneElseSaved) void doSave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, saving, someoneElseSaved, doSave]);

  // Unsaved changes: ask before closing the tab or leaving the memo
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    const release = setLeaveGuard(UNSAVED_PROMPT);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      release();
    };
  }, [dirty]);

  const cancelEditing = () => {
    if (dirty && !window.confirm(UNSAVED_PROMPT)) return;
    setEditing(false);
    clearDrafts(threadId);
    setError(null);
  };

  return (
    <div className="page">
      <header className="topbar">
        {memo.categoryId !== undefined && (
          <Link className="back" to={categoryPath(memo.guildId, memo.categoryId)}>
            ← <CategoryIcon icon={categoryIcon} name={categoryName} /> {plainName(categoryName) ?? "Memos"}
          </Link>
        )}
        <div className="spacer" />
        <Viewers threadId={threadId} editingName={lockedBy} />
        {memo && (
          <span className="muted small">
            Edited by {memo.updatedBy} {timeAgo(memo.updatedAt)} · v{memo.version}
          </span>
        )}
        {!editing && memo && (
          <button
            className="secondary"
            onClick={() => {
              setShowHistory((s) => !s);
              setDiffOf(null);
            }}
          >
            {showHistory ? "Hide history" : "History"}
          </button>
        )}
        {editing ? (
          <>
            <button className="secondary" onClick={cancelEditing} disabled={saving}>
              Cancel
            </button>
            <button
              className={dirty ? "unsaved" : undefined}
              onClick={() => void doSave()}
              disabled={saving || someoneElseSaved}
              title={dirty ? "You have unsaved changes" : "No changes yet"}
            >
              {saving ? "Saving…" : dirty ? "● Save (Ctrl+S)" : "Save (Ctrl+S)"}
            </button>
          </>
        ) : (
          <>
            {lockedBy !== null && <span className="badge">✏️ {lockedBy} is editing</span>}
            <button
              onClick={startEditing}
              disabled={lockedBy !== null}
              title={lockedBy !== null ? `${lockedBy} is editing` : undefined}
            >
              Edit
            </button>
          </>
        )}
        <UserBadge />
      </header>

      {(someoneElseSaved || error) && (
        <div className="banner">
          <span>
            {someoneElseSaved
              ? `${memo?.updatedBy ?? "Someone"} saved a new version while you were editing.`
              : error}
          </span>
          {someoneElseSaved && (
            <>
              <button className="secondary" onClick={startEditing}>
                Load their version (discard mine)
              </button>
              <button className="danger" onClick={() => void doSave(true)}>
                Overwrite with mine
              </button>
            </>
          )}
        </div>
      )}

      {editing ? (
        <main className="editor-single">
          <input
            className="title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
          />
          {richError === null ? (
            <Suspense fallback={<p className="muted">Loading editor…</p>}>
              <RichEditor
                key={editorKey}
                markdown={content}
                onChange={setContent}
                onParseError={setRichError}
                uploadImage={uploadImage}
              />
            </Suspense>
          ) : (
            <>
              <p className="muted small">
                This memo has markdown the visual editor can't handle, so it opens as plain text.
              </p>
              <textarea
                className="plain-editor"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                autoFocus
              />
            </>
          )}
        </main>
      ) : (
        <main className="viewer">
          <RecentList current={threadId} />
          <article>
            {diffOf ? (
              <DiffView entry={diffOf} onClose={() => setDiffOf(null)} />
            ) : (
              <>
                <DraftsNotice
                  key={threadId}
                  threadId={threadId}
                  memoVersion={memo.version}
                  onOpen={(d) => void beginEdit(d.title, d.content)}
                />
                <h1 className="doc-title">{memo.title || "(Untitled)"}</h1>
                <Contributors threadId={threadId} />
                {changedCount > 0 && (
                  <p className="changed-note small">
                    <span className="changed-dot" /> {changedCount} part{changedCount === 1 ? "" : "s"} changed
                    since you last opened this memo.{" "}
                    <button className="link-button" onClick={() => setSeenBase(null)}>
                      Clear highlights
                    </button>
                  </p>
                )}
                <Markdown text={memo.content} seen={seenBase} onBlocks={onBlocks} />
              </>
            )}
          </article>
          {showHistory && (
            <History memo={memo} selected={diffOf} onSelect={setDiffOf} />
          )}
        </main>
      )}
    </div>
  );
}

/** A version of the memo: the current one or an entry from revisions. */
type HistoryEntry = {
  key: string;
  version: number;
  title: string;
  content: string;
  updatedAt: number;
  updatedBy: string;
  current: boolean;
  /** The version before it, or null when it isn't loaded (or there is none). */
  previous: { version: number; title: string; content: string } | null;
};

/** Every version listed newest first; click one to see what it changed. Read-only on purpose. */
function History({
  memo,
  selected,
  onSelect,
}: {
  memo: Memo;
  selected: HistoryEntry | null;
  onSelect: (e: HistoryEntry | null) => void;
}) {
  const revisions = useQuery(api.memos.revisions, { threadId: memo.threadId }) as
    | Revision[]
    | undefined;
  if (revisions === undefined) {
    return (
      <aside className="history">
        <h3>History</h3>
        <p className="muted">Loading…</p>
      </aside>
    );
  }
  const raw = [
    { key: "current", ...pick(memo), current: true },
    ...revisions.map((r) => ({ key: r._id as string, ...pick(r), current: false })),
  ];
  const entries: HistoryEntry[] = raw.map((e, i) => {
    const prev = raw[i + 1];
    return {
      ...e,
      previous: prev ? { version: prev.version, title: prev.title, content: prev.content } : null,
    };
  });
  return (
    <aside className="history">
      <h3>History</h3>
      <p className="muted small">Click a version to see what changed in it.</p>
      <ul>
        {entries.map((e) => (
          <li key={e.key}>
            <button
              className={`history-item ${selected?.key === e.key ? "active" : ""}`}
              onClick={() => onSelect(selected?.key === e.key ? null : e)}
            >
              <span>
                v{e.version} · {e.updatedBy}
                {e.current && <span className="muted"> (current)</span>}
              </span>
              <span className="muted small">{timeAgo(e.updatedAt)}</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function pick(r: { version: number; title: string; content: string; updatedAt: number; updatedBy: string }) {
  const { version, title, content, updatedAt, updatedBy } = r;
  return { version, title, content, updatedAt, updatedBy };
}

function DiffView({ entry, onClose }: { entry: HistoryEntry; onClose: () => void }) {
  const prev = entry.previous;
  return (
    <div className="diff-view">
      <div className="diff-head">
        <div>
          <strong>
            v{entry.version}
            {entry.current ? " (current)" : ""}
          </strong>{" "}
          by {entry.updatedBy} · {new Date(entry.updatedAt).toLocaleString()}
          <div className="muted small">
            {prev
              ? `Changes since v${prev.version}`
              : entry.version === 1
                ? "The first version"
                : "Older versions aren't kept, so this shows the whole text."}
          </div>
        </div>
        <button className="secondary" onClick={onClose}>
          Back to memo
        </button>
      </div>
      {prev && prev.title !== entry.title && (
        <p className="small">
          Title: <del className="diff-del">{prev.title || "(Untitled)"}</del> →{" "}
          <ins className="diff-add">{entry.title || "(Untitled)"}</ins>
        </p>
      )}
      <Diff before={prev?.content ?? ""} after={entry.content} />
    </div>
  );
}

/** Unsaved drafts this browser kept for this memo (see drafts.ts). */
function DraftsNotice({
  threadId,
  memoVersion,
  onOpen,
}: {
  threadId: string;
  memoVersion: number;
  onOpen: (d: Draft) => void;
}) {
  const [drafts, setDrafts] = useState(() => draftsFor(threadId));
  const [open, setOpen] = useState(false);
  // (Keyed by threadId by the parent, so the initial state is always for this memo.)
  useEffect(() => onDraftsChanged(() => setDrafts(draftsFor(threadId))), [threadId]);
  if (drafts.length === 0) return null;
  return (
    <div className="drafts">
      <div className="row">
        <span>
          💾 This browser kept {drafts.length} unsaved draft{drafts.length === 1 ? "" : "s"} of this memo.
        </span>
        <div className="spacer" />
        <button className="secondary small-btn" onClick={() => setOpen((o) => !o)}>
          {open ? "Hide" : "Show"}
        </button>
        <button
          className="secondary small-btn"
          onClick={() => {
            if (window.confirm("Discard all unsaved drafts of this memo?")) clearDrafts(threadId);
          }}
        >
          Discard all
        </button>
      </div>
      {open && (
        <ul>
          {drafts.map((d) => (
            <li key={d.savedAt} className="row">
              <span>
                {timeAgo(d.savedAt)} · {d.title || "(Untitled)"}{" "}
                <span className="muted small">({d.content.length.toLocaleString()} chars)</span>
                {d.baseVersion < memoVersion && (
                  <span className="muted small">
                    {" "}· started from v{d.baseVersion}, the memo is now v{memoVersion}; saving it would replace the newer changes
                  </span>
                )}
              </span>
              <div className="spacer" />
              <button className="small-btn" onClick={() => onOpen(d)}>
                Open in editor
              </button>
              <button className="secondary small-btn" onClick={() => removeDraft(threadId, d.savedAt)}>
                Discard
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
