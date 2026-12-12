import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import Markdown from "./Markdown";
import UserBadge from "./UserBadge";
import { categoryPath, setLeaveGuard, timeAgo } from "./util";

const UNSAVED_PROMPT = "You have unsaved changes. Leave without saving?";
import { Link } from "./Link";
import { formatMarkdown } from "./format";
import RecentList from "./RecentList";
import { rememberMemo } from "./recent";

import type { Doc } from "../convex/_generated/dataModel";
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
  const [formatting, setFormatting] = useState(false);

  const currentVersion = memo?.version ?? 0;
  const someoneElseSaved = editing && currentVersion !== baseVersion;

  // What the memo looked like when editing started; differences from it are unsaved changes.
  const [saved, setSaved] = useState({ title: "", content: "" });
  const dirty = editing && (title !== saved.title || content !== saved.content);

  const startEditing = useCallback(() => {
    setTitle(memo?.title ?? "");
    setContent(memo?.content ?? "");
    setSaved({ title: memo?.title ?? "", content: memo?.content ?? "" });
    setBaseVersion(memo?.version ?? 0);
    setError(null);
    setEditing(true);
  }, [memo]);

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

  const doFormat = useCallback(async () => {
    setFormatting(true);
    try {
      setContent(await formatMarkdown(content));
      setError(null);
    } catch (e) {
      setError(`Couldn't format: ${(e as Error).message.split("\n")[0]}`);
    } finally {
      setFormatting(false);
    }
  }, [content]);

  // Ctrl/Cmd + S to save, Shift+Alt+F to format
  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        if (!saving && !someoneElseSaved) void doSave();
      } else if (e.shiftKey && e.altKey && e.code === "KeyF") {
        e.preventDefault();
        if (!formatting) void doFormat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, saving, someoneElseSaved, doSave, formatting, doFormat]);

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
            <button
              className="secondary"
              onClick={() => void doFormat()}
              disabled={formatting}
              title="Tidy up markdown and align tables (Shift+Alt+F)"
            >
              {formatting ? "Formatting…" : "Format"}
            </button>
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
          <button onClick={startEditing}>Edit</button>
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
        <main className="editor">
          <div className="pane">
            <input
              className="title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
            />
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={"## Decision\n- ...\n\n## Discussion summary\n- ..."}
              autoFocus
            />
          </div>
          <div className="pane preview">
            <h1 className="doc-title">{title || "(Untitled)"}</h1>
            <Markdown text={content} />
          </div>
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
                setSaved({ title: memo.title, content: memo.content });
                setTitle(r.title);
                setContent(r.content);
                setBaseVersion(memo.version);
                setError(null);
                setShowHistory(false);
                setEditing(true);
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
