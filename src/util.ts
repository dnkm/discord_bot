export function timeAgo(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(ts).toLocaleString();
}

let leaveGuard: string | null = null;

/** While set, in-app navigation asks for confirmation with this message. Returns a release function. */
export function setLeaveGuard(message: string): () => void {
  leaveGuard = message;
  return () => {
    if (leaveGuard === message) leaveGuard = null;
  };
}

export function navigate(to: string) {
  if (leaveGuard !== null && !window.confirm(leaveGuard)) return;
  leaveGuard = null;
  window.history.pushState(null, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export const memoPath = (threadId: string) => `/m/${threadId}`;
export const categoryPath = (guildId: string, categoryId: string) => `/c/${guildId}/${categoryId}`;

/** Name of the one browser tab that memo links from Discord reuse. */
export const APP_WINDOW_NAME = "discord-memo-app";
