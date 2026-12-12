import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { Link } from "./Link";
import { memoPath, timeAgo } from "./util";
import { forgetMemo } from "./recent";

const TRASH_DAYS = 30;

type Item = { threadId: string; title: string; updatedAt: number; updatedBy: string };

export default function MemoList({ memos, canDelete }: { memos: Item[]; canDelete: boolean }) {
  const remove = useMutation(api.memos.remove);
  if (memos.length === 0) return <p className="muted">No memos yet.</p>;
  return (
    <ul className="memo-list">
      {memos.map((m) => (
        <li key={m.threadId}>
          <Link to={memoPath(m.threadId)}>{m.title || "(Untitled)"}</Link>
          <span className="row">
            <span className="muted">
              {m.updatedBy} · {timeAgo(m.updatedAt)}
            </span>
            {canDelete && (
              <button
                className="danger small-btn"
                onClick={() => {
                  if (window.confirm(`Move "${m.title || "(Untitled)"}" to the trash? You can restore it from the trash for ${TRASH_DAYS} days.`)) {
                    void remove({ threadId: m.threadId });
                    forgetMemo(m.threadId);
                  }
                }}
              >
                Delete
              </button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
