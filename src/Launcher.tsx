import { useEffect, useState } from "react";
import { APP_WINDOW_NAME, memoPath } from "./util";

const POPUP_HINT_KEY = "memo.popupHintDismissed";

/**
 * Discord opens every link in a new tab. Links point here (/o/<id>) instead of
 * straight at the memo: this tab opens the memo in the one named memo tab and
 * then closes itself. That needs pop-ups allowed for this site once. If the
 * pop-up is blocked, this tab simply becomes the memo tab.
 */
export default function Launcher({ threadId, onFallback }: { threadId: string; onFallback: () => void }) {
  const [state, setState] = useState<"launching" | "opened">("launching");

  useEffect(() => {
    const target = memoPath(threadId);
    // This tab already is the memo tab (e.g. reloaded): just show the memo.
    if (window.name === APP_WINDOW_NAME) {
      window.history.replaceState(null, "", target);
      onFallback();
      return;
    }
    const w = window.open(target, APP_WINDOW_NAME);
    if (w === null) {
      // Pop-up blocked: become the memo tab ourselves.
      window.history.replaceState(null, "", target);
      if (localStorage.getItem(POPUP_HINT_KEY) === null) {
        sessionStorage.setItem("memo.showPopupHint", "1");
      }
      onFallback();
      return;
    }
    w.focus();
    window.close();
    // Still here: the browser won't let this tab close itself.
    const t = setTimeout(() => setState("opened"), 300);
    return () => clearTimeout(t);
  }, [threadId, onFallback]);

  return (
    <div className="centered">
      {state === "launching" ? (
        <p className="muted">Opening memo…</p>
      ) : (
        <>
          <p>The memo opened in your memo tab. You can close this tab.</p>
          <button className="secondary" onClick={() => window.location.replace(memoPath(threadId))}>
            Show it here instead
          </button>
        </>
      )}
    </div>
  );
}

/** One-time hint shown when the launcher's pop-up was blocked. */
export function PopupHint() {
  const [show, setShow] = useState(() => sessionStorage.getItem("memo.showPopupHint") === "1");
  if (!show) return null;
  const dismiss = () => {
    sessionStorage.removeItem("memo.showPopupHint");
    localStorage.setItem(POPUP_HINT_KEY, "1");
    setShow(false);
  };
  return (
    <div className="banner">
      <span>
        Tip: allow pop-ups for this site (icon at the right of the address bar) and memo links
        from Discord will reuse one tab instead of opening a new one each time.
      </span>
      <button className="secondary" onClick={dismiss}>
        Got it
      </button>
    </div>
  );
}
