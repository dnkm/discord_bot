import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Centered } from "./Gate";
import { Link } from "./Link";
import UserBadge from "./UserBadge";
import { adminGuildPath, categoryPath } from "./util";

function Shell({ back, title, children }: { back?: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="page">
      <header className="topbar">
        {back}
        <h1>{title}</h1>
        <span className="badge">Super admin</span>
        <div className="spacer" />
        <UserBadge />
      </header>
      <main className="home">{children}</main>
    </div>
  );
}

/** Super admin: every server that has memos. */
export function AdminGuilds() {
  const guilds = useQuery(api.admin.guilds);
  if (guilds === undefined) return <Centered>Loading…</Centered>;
  return (
    <Shell title="🛠 Servers">
      {guilds.length === 0 ? (
        <p className="muted">No memos yet. Use /memo in a Discord thread to create one.</p>
      ) : (
        <ul className="memo-list">
          {guilds.map((g) => (
            <li key={g.guildId}>
              <Link to={adminGuildPath(g.guildId)}>{g.name}</Link>
              <span className="muted">{g.count} memos</span>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

/** Super admin: every category in one server, Uncategorized included. */
export function AdminCategories({ guildId }: { guildId: string }) {
  const me = useQuery(api.users.me);
  const data = useQuery(api.admin.categories, me?.isSuperAdmin ? { guildId } : "skip");
  if (me === undefined) return <Centered>Loading…</Centered>;
  if (!me?.isSuperAdmin) return <Centered>Super admin only.</Centered>;
  if (data === undefined) return <Centered>Loading…</Centered>;
  return (
    <Shell
      back={
        <Link className="back" to="/">
          ← Servers
        </Link>
      }
      title={`🛠 ${data.guildName}`}
    >
      {data.categories.length === 0 ? (
        <p className="muted">No memos in this server.</p>
      ) : (
        <ul className="memo-list">
          {data.categories.map((c) => (
            <li key={c.categoryId}>
              <Link to={categoryPath(guildId, c.categoryId)}>📁 {c.name}</Link>
              <span className="muted">{c.count} memos</span>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
