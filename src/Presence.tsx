import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { useNow } from "./util";

/** Avatars of the other people who have this memo open right now. */
export function Viewers({ threadId, editingName }: { threadId: string; editingName: string | null }) {
  const viewers = useQuery(api.presence.viewers, { threadId });
  const now = useNow(10_000);
  const others = (viewers ?? []).filter((v) => !v.me && v.expiresAt > now);
  if (others.length === 0) return null;
  const names = others.map((v) => v.name).join(", ");
  return (
    <span className="viewers" title={`Viewing now: ${names}`}>
      <span className="avatar-stack">
        {others.slice(0, 5).map((v) => (
          <span key={v.userId} className={`avatar live ${v.name === editingName ? "editing" : ""}`}>
            <img src={v.avatarUrl} alt={v.name} />
          </span>
        ))}
      </span>
      <span className="muted small">{others.length === 1 ? `${others[0].name} is here` : `${others.length} here`}</span>
    </span>
  );
}

/** Everyone who has written this memo, as a row of overlapping avatars. */
export function Contributors({ threadId }: { threadId: string }) {
  const people = useQuery(api.memos.contributors, { threadId });
  if (!people || people.length === 0) return null;
  return (
    <div className="contributors">
      <span className="avatar-stack">
        {people.slice(0, 8).map((p) => (
          <span key={p.name} className="avatar" title={`${p.name} · ${p.edits} edit${p.edits === 1 ? "" : "s"}`}>
            {p.avatarUrl ? <img src={p.avatarUrl} alt={p.name} /> : <span className="avatar-initial">{p.name[0]}</span>}
          </span>
        ))}
        {people.length > 8 && <span className="avatar more">+{people.length - 8}</span>}
      </span>
      <span className="muted small">
        {people.length === 1 ? `Written by ${people[0].name}` : `${people.length} contributors`}
      </span>
    </div>
  );
}
