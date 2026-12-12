import { Link } from "./Link";
import { useRecent } from "./recent";
import { memoPath } from "./util";

export default function RecentList({ current }: { current: string }) {
  const recent = useRecent(current);
  if (recent.length === 0) return null;
  return (
    <nav className="recent">
      <h3>Recent</h3>
      <ul>
        {recent.map((m) => (
          <li key={m.threadId}>
            <Link to={memoPath(m.threadId)}>{m.title || "(Untitled)"}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
