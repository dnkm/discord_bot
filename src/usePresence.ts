import { useEffect } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";

/** Tells everyone else that I have this memo open, for as long as the page is mounted. */
export function usePresence(threadId: string) {
  const heartbeat = useMutation(api.presence.heartbeat);
  const leave = useMutation(api.presence.leave);
  useEffect(() => {
    const beat = () => void heartbeat({ threadId }).catch(() => {});
    beat();
    const timer = setInterval(beat, 20_000);
    const onVisible = () => document.visibilityState === "visible" && beat();
    document.addEventListener("visibilitychange", onVisible);
    const onHide = () => void leave({ threadId }).catch(() => {});
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onHide);
      onHide();
    };
  }, [threadId, heartbeat, leave]);
}
