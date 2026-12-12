import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import MemoPage from "./MemoPage";
import CategoryPage from "./CategoryPage";
import { AdminCategories, AdminGuilds } from "./Admin";
import Gate, { Centered } from "./Gate";
import UserBadge from "./UserBadge";

function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return path;
}

function Route({ path }: { path: string }) {
  let m: RegExpMatchArray | null;
  if ((m = path.match(/^\/m\/([^/]+)\/?$/))) return <MemoPage threadId={m[1]} />;
  if ((m = path.match(/^\/c\/([^/]+)\/([^/]+)\/?$/)))
    return <CategoryPage guildId={m[1]} categoryId={m[2]} />;
  if ((m = path.match(/^\/admin\/([^/]+)\/?$/))) return <AdminCategories guildId={m[1]} />;
  return <Home />;
}

export default function App() {
  const path = usePath();
  return (
    <Gate>
      <Route path={path} />
    </Gate>
  );
}

function Home() {
  const me = useQuery(api.users.me);
  if (me === undefined) return <Centered>Loading…</Centered>;
  if (me?.isSuperAdmin) return <AdminGuilds />;
  return (
    <div className="page">
      <header className="topbar">
        <h1>📝 Memos</h1>
        <div className="spacer" />
        <UserBadge />
      </header>
      <main className="home">
        <p>
          Type <code>/memo</code> in a Discord thread to get a link to that thread's memo.
        </p>
        <p className="muted">
          From a memo, the link at the top left shows every memo in the same Discord category.
        </p>
      </main>
    </div>
  );
}
