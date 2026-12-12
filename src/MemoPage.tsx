import { lazy, Suspense, useCallback, useEffect, useState } from "react";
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
      return <MemoView threadId={threadId} memo={data.memo} categoryName={data.categoryName} />;
  }
}

function MemoView({
  threadId,
  memo,
  categoryName,
}: {
  threadId: string;
  memo: Memo;
  categoryName: string | null;
}) {
  const save = useMutation(api.memos.save);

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
    setError(null);
  };

  return (
    <div className="page">
      <header className="topbar">
        {memo.categoryId !== undefined && (
          <Link className="back" to={categoryPath(memo.guildId, memo.categoryId)}>
            ← {categoryName ?? "Memos"}
          </Link>
        )}
        <div className="spacer" />
        {memo && (
          <span className="muted small">
            Edited by {memo.updatedBy} {timeAgo(memo.updatedAt)} · v{memo.version}
          </span>
        )}
        {!editing && memo && (
          <button className="secondary" onClick={() => setShowHistory((s) => !s)}>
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
            <h1 className="doc-title">{memo?.title || "(Untitled)"}</h1>
            <Markdown text={memo?.content ?? ""} />
          </article>
          {showHistory && memo && (
            <History
              threadId={threadId}
              onRestore={(r) => {
                setShowHistory(false);
                void beginEdit(r.title, r.content);
              }}
            />
          )}
        </main>
      )}
    </div>
  );
}

function History({
  threadId,
  onRestore,
}: {
  threadId: string;
  onRestore: (r: Revision) => void;
}) {
  const revisions = useQuery(api.memos.revisions, { threadId }) as Revision[] | undefined;
  return (
    <aside className="history">
      <h3>History</h3>
      {revisions === undefined ? (
        <p className="muted">Loading…</p>
      ) : revisions.length === 0 ? (
        <p className="muted">No earlier versions.</p>
      ) : (
        <ul>
          {revisions.map((r) => (
            <li key={r._id}>
              <div>
                v{r.version} · {r.updatedBy}
                <div className="muted small">{timeAgo(r.updatedAt)}</div>
              </div>
              <button className="secondary" onClick={() => onRestore(r)}>
                Edit from this
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
