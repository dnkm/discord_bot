import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import Markdown from "./Markdown";
import { navigate } from "./App";
import { getAuthorName, setAuthorName, timeAgo } from "./util";

type Memo = {
  threadId: string;
  title: string;
  content: string;
  version: number;
  updatedAt: number;
  updatedBy: string;
};

type Revision = Omit<Memo, "threadId"> & { _id: string };

export default function MemoPage({ threadId }: { threadId: string }) {
  const memo = useQuery(api.memos.get, { threadId }) as Memo | null | undefined;
  const save = useMutation(api.memos.save);

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [baseVersion, setBaseVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [author, setAuthor] = useState(getAuthorName());

  const currentVersion = memo?.version ?? 0;
  const someoneElseSaved = editing && currentVersion !== baseVersion;

  const startEditing = useCallback(() => {
    setTitle(memo?.title ?? "");
    setContent(memo?.content ?? "");
    setBaseVersion(memo?.version ?? 0);
    setError(null);
    setEditing(true);
  }, [memo]);

  const doSave = useCallback(
    async (force = false) => {
      let name = author.trim();
      if (!name) {
        name = (window.prompt("이름을 알려주세요 (수정 기록에 표시돼요)") ?? "").trim();
        if (!name) return;
        setAuthorName(name);
        setAuthor(name);
      }
      setSaving(true);
      setError(null);
      try {
        const res = (await save({
          threadId,
          title: title.trim(),
          content,
          baseVersion: force ? currentVersion : baseVersion,
          author: name,
        })) as { ok: boolean };
        if (res.ok) {
          setEditing(false);
        } else {
          setError("그 사이에 다른 사람이 저장했어요. 내용을 확인한 뒤 다시 저장해 주세요.");
        }
      } catch (e) {
        setError(`저장하지 못했어요: ${(e as Error).message}`);
      } finally {
        setSaving(false);
      }
    },
    [author, save, threadId, title, content, baseVersion, currentVersion],
  );

  // Ctrl/Cmd + S 로 저장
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

  // 편집 중에 창을 닫으려 하면 경고
  useEffect(() => {
    if (!editing) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [editing]);

  if (memo === undefined) {
    return <div className="page"><p className="muted pad">불러오는 중…</p></div>;
  }

  return (
    <div className="page">
      <header className="topbar">
        <a
          href="/"
          className="back"
          onClick={(e) => {
            e.preventDefault();
            navigate("/");
          }}
        >
          ← 메모 목록
        </a>
        <div className="spacer" />
        {memo && (
          <span className="muted small">
            {memo.updatedBy}님이 {timeAgo(memo.updatedAt)} 수정 · v{memo.version}
          </span>
        )}
        {!editing && memo && (
          <button className="secondary" onClick={() => setShowHistory((s) => !s)}>
            {showHistory ? "기록 닫기" : "수정 기록"}
          </button>
        )}
        {editing ? (
          <>
            <button className="secondary" onClick={() => setEditing(false)} disabled={saving}>
              취소
            </button>
            <button onClick={() => void doSave()} disabled={saving || someoneElseSaved}>
              {saving ? "저장 중…" : "저장 (Ctrl+S)"}
            </button>
          </>
        ) : (
          <button onClick={startEditing}>편집</button>
        )}
      </header>

      {(someoneElseSaved || error) && (
        <div className="banner">
          <span>
            {someoneElseSaved
              ? `편집하는 동안 ${memo?.updatedBy ?? "누군가"}님이 새 버전을 저장했어요.`
              : error}
          </span>
          {someoneElseSaved && (
            <>
              <button className="secondary" onClick={startEditing}>
                새 버전 불러오기 (내 수정 버림)
              </button>
              <button className="danger" onClick={() => void doSave(true)}>
                내 버전으로 덮어쓰기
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
              placeholder="제목"
            />
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={"## 결론\n- ...\n\n## 논의 요약\n- ..."}
              autoFocus
            />
          </div>
          <div className="pane preview">
            <h1 className="doc-title">{title || "(제목 없음)"}</h1>
            <Markdown text={content} />
          </div>
        </main>
      ) : (
        <main className="viewer">
          <article>
            <h1 className="doc-title">{memo?.title || "(제목 없음)"}</h1>
            <Markdown text={memo?.content ?? ""} />
          </article>
          {showHistory && memo && (
            <History
              threadId={threadId}
              onRestore={(r) => {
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
      <h3>수정 기록</h3>
      {revisions === undefined ? (
        <p className="muted">불러오는 중…</p>
      ) : revisions.length === 0 ? (
        <p className="muted">이전 버전이 없어요.</p>
      ) : (
        <ul>
          {revisions.map((r) => (
            <li key={r._id}>
              <div>
                v{r.version} · {r.updatedBy}
                <div className="muted small">{timeAgo(r.updatedAt)}</div>
              </div>
              <button className="secondary" onClick={() => onRestore(r)}>
                이 버전으로 편집
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
