import { useCallback, useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import MemoPage from "./MemoPage";
import CategoryPage from "./CategoryPage";
import { AdminCategories, AdminGuilds } from "./Admin";
import Gate, { Centered } from "./Gate";
import UserBadge from "./UserBadge";
import { useSupersededByNewerTab } from "./singleTab";
import Launcher, { PopupHint } from "./Launcher";
import { APP_WINDOW_NAME } from "./util";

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
  if ((m = path.match(/^\/[mo]\/([^/]+)\/?$/))) return <MemoPage threadId={m[1]} />;
  if ((m = path.match(/^\/c\/([^/]+)\/([^/]+)\/?$/)))
    return <CategoryPage guildId={m[1]} categoryId={m[2]} />;
  if ((m = path.match(/^\/admin\/([^/]+)\/?$/))) return <AdminCategories guildId={m[1]} />;
  return <Home />;
}

export default function App() {
  const path = usePath();
  const [fellBack, setFellBack] = useState(false);
  const onFallback = useCallback(() => setFellBack(true), []);
  const launch = path.match(/^\/o\/([^/]+)\/?$/);
  if (launch && !fellBack) return <Launcher threadId={launch[1]} onFallback={onFallback} />;
  return <MemoApp path={path} />;
}

function MemoApp({ path }: { path: string }) {
  useEffect(() => {
    // Mark this tab as the memo tab so launcher links reuse it.
    window.name = APP_WINDOW_NAME;
  }, []);
  const [superseded, dismiss] = useSupersededByNewerTab();
  return (
    <Gate>
      {superseded && (
        <div className="banner">
          <span>Memos are open in a newer tab. You can close this one.</span>
          <button className="secondary" onClick={dismiss}>
            Keep using this tab
          </button>
        </div>
      )}
      <PopupHint />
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
