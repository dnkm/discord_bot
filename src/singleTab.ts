import { useEffect, useState } from "react";

/**
 * Discord always opens links in a new browser tab, and a page can't steer that.
 * So when a new tab of this app opens, it tells the older ones, and they close
 * themselves where the browser allows it (usually a tab opened from a link that
 * hasn't navigated since). Tabs the browser won't close show a notice instead.
 */
export function useSupersededByNewerTab(): [boolean, () => void] {
  const [superseded, setSuperseded] = useState(false);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("memo-tabs");
    const me = crypto.randomUUID();
    channel.onmessage = (e: MessageEvent<{ type: string; from: string }>) => {
      if (e.data?.type !== "opened" || e.data.from === me) return;
      window.close();
      // Still here: the browser refused to close this tab.
      setTimeout(() => setSuperseded(true), 200);
    };
    channel.postMessage({ type: "opened", from: me });
    return () => channel.close();
  }, []);
  return [superseded, () => setSuperseded(false)];
}
