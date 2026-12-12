import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Centered } from "./Gate";
import { Link } from "./Link";
import MemoList from "./MemoList";
import UserBadge from "./UserBadge";
import { categoryPath, timeAgo } from "./util";
import CategoryIcon from "./CategoryIcon";
import { plainName } from "./categoryNames";

/** Super admin: every server, its categories and memo counts on one page. */
export function AdminOverview() {
  const guilds = useQuery(api.admin.overview);
  const rescan = useMutation(api.admin.rescan);
  const [notice, setNotice] = useState<string | null>(null);

  const runRescan = async (guildId?: string) => {
    const n = await rescan(guildId ? { guildId } : {});
    setNotice(`Re-scanning ${n} memos with Discord. This takes about ${Math.ceil((n * 0.3) / 60) || 1} min.`);
  };

  return (
    <div className="page">
      <header className="topbar">
        <h1>🛠 All servers</h1>
        <span className="badge">Super admin</span>
        <div className="spacer" />
        <button className="secondary" onClick={() => void runRescan()} title="Look up every memo's category and names again">
          Re-scan all
        </button>
        <UserBadge />
      </header>
      {notice && (
        <div className="banner">
          <span>{notice}</span>
          <button className="secondary" onClick={() => setNotice(null)}>
            OK
          </button>
        </div>
      )}
      <main className="home">
        {guilds === undefined ? (
          <Centered>Loading…</Centered>
        ) : guilds.length === 0 ? (
          <p className="muted">No memos yet. Use /memo in a Discord thread to create one.</p>
        ) : (
          guilds.map((g) => (
            <section key={g.guildId} className="guild">
              <div className="guild-head">
                <h2>{g.name}</h2>
                <span className="muted">{g.total} memos</span>
                <div className="spacer" />
                <button className="secondary small-btn" onClick={() => void runRescan(g.guildId)}>
                  Re-scan
                </button>
              </div>
              <ul className="memo-list">
                {g.categories.map((c) => (
                  <li key={c.categoryId}>
                    <Link className="category-link" to={categoryPath(g.guildId, c.categoryId)}>
                      <CategoryIcon icon={c.icon} name={c.name} />
                      {plainName(c.name)}
                    </Link>
                    <span className="muted">{c.count}</span>
                  </li>
                ))}
              </ul>
              {g.pending.length > 0 && (
                <div className="pending">
                  <p className="muted">
                    ⏳ {g.pending.length} without a category yet (lookup pending or failed; try
                    Re-scan, and check the Convex logs if it stays here):
                  </p>
                  <MemoList memos={g.pending} canDelete />
                </div>
              )}
            </section>
          ))
        )}
        <Trash />
      </main>
    </div>
  );
}

/** Deleted memos: restore, or delete for good (they are also purged after 30 days). */
function Trash() {
  const items = useQuery(api.memos.trash);
  const restore = useMutation(api.memos.restore);
  const purge = useMutation(api.memos.purge);
  if (!items || items.length === 0) return null;
  return (
    <section className="guild trash">
      <div className="guild-head">
        <h2>🗑️ Trash</h2>
        <span className="muted">{items.length} memos · emptied automatically after 30 days</span>
        <div className="spacer" />
        <button
          className="danger small-btn"
          onClick={() => {
            if (window.confirm(`Delete all ${items.length} memos in the trash for good? This can't be undone.`))
              void purge({});
          }}
        >
          Empty trash
        </button>
      </div>
      <ul className="memo-list">
        {items.map((m) => (
          <li key={m.threadId}>
            <span>
              {m.title || "(Untitled)"} <span className="muted small">· {m.guildName}</span>
            </span>
            <span className="row">
              <span className="muted">deleted {timeAgo(m.deletedAt)}</span>
              <button className="secondary small-btn" onClick={() => void restore({ threadId: m.threadId })}>
                Restore
              </button>
              <button
                className="danger small-btn"
                onClick={() => {
                  if (window.confirm(`Delete "${m.title || "(Untitled)"}" and its history for good? This can't be undone.`))
                    void purge({ threadId: m.threadId });
                }}
              >
                Delete forever
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
