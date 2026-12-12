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
        <h1>📝 Memos</h1>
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
            placeholder="Thread ID or memo name"
          />
          <button type="submit">Open</button>
        </form>
        <p className="hint">
          Type <code>/memo</code> in a Discord thread to get a link to that thread's memo.
        </p>
        <h2>Recent memos</h2>
        {memos === undefined ? (
          <p className="muted">Loading…</p>
        ) : memos.length === 0 ? (
          <p className="muted">No memos yet.</p>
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
                  {m.title || "(Untitled)"}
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
