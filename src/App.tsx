import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import MemoPage from "./MemoPage";
import Gate from "./Gate";
import UserBadge from "./UserBadge";
import { navigate, timeAgo } from "./util";

function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return path;
}

export default function App() {
  const path = usePath();
  const match = path.match(/^\/m\/([^/]+)\/?$/);
  return (
    <Gate>
      {match ? <MemoPage threadId={decodeURIComponent(match[1])} /> : <Home />}
    </Gate>
  );
}

type MemoSummary = {
  threadId: string;
  title: string;
  updatedAt: number;
  updatedBy: string;
};

function Home() {
  const memos = useQuery(api.memos.list) as MemoSummary[] | undefined;
  const [newId, setNewId] = useState("");

  return (
    <div className="page">
      <header className="topbar">
        <h1>📝 메모장</h1>
        <div className="spacer" />
        <UserBadge />
      </header>
      <main className="home">
        <form
          className="new-memo"
          onSubmit={(e) => {
            e.preventDefault();
            const id = newId.trim();
            if (id) navigate(`/m/${encodeURIComponent(id)}`);
          }}
        >
          <input
            value={newId}
            onChange={(e) => setNewId(e.target.value)}
            placeholder="스레드 ID 또는 메모 이름"
          />
          <button type="submit">열기</button>
        </form>
        <p className="hint">
          디스코드 스레드에서 <code>/memo</code>를 치면 그 스레드 메모 링크가 생겨요.
        </p>
        <h2>최근 메모</h2>
        {memos === undefined ? (
          <p className="muted">불러오는 중…</p>
        ) : memos.length === 0 ? (
          <p className="muted">아직 메모가 없어요.</p>
        ) : (
          <ul className="memo-list">
            {memos.map((m) => (
              <li key={m.threadId}>
                <a
                  href={`/m/${encodeURIComponent(m.threadId)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`/m/${encodeURIComponent(m.threadId)}`);
                  }}
                >
                  {m.title || "(제목 없음)"}
                </a>
                <span className="muted">
                  {m.updatedBy} · {timeAgo(m.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
