/**
 * Local safety copies of memos being edited, in case the tab crashes or is closed by accident.
 * Kept only in this browser's localStorage: a snapshot every minute while there are unsaved
 * changes, the last 5 per memo and 30 in total (oldest dropped first).
 * Cleared for a memo once it is saved or the edit is deliberately discarded.
 */
export type Draft = {
  threadId: string;
  title: string;
  content: string;
  /** The memo version the edit started from */
  baseVersion: number;
  savedAt: number;
};

const KEY = "memo.drafts";
const PER_MEMO = 5;
const TOTAL = 30;
const EVENT = "memo-drafts-changed";

function readAll(): Draft[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(list: Draft[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage full: drop the oldest half and try once more.
    try {
      localStorage.setItem(KEY, JSON.stringify(list.slice(Math.floor(list.length / 2))));
    } catch {
      // give up quietly; drafts are best effort
    }
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Drafts for one memo, newest first. */
export function draftsFor(threadId: string): Draft[] {
  return readAll()
    .filter((d) => d.threadId === threadId)
    .sort((a, b) => b.savedAt - a.savedAt);
}

/** Add a snapshot (skipped when it's identical to the newest one for this memo). */
export function saveDraft(draft: Omit<Draft, "savedAt">) {
  const all = readAll(); // oldest first
  const mine = all.filter((d) => d.threadId === draft.threadId);
  const last = mine[mine.length - 1];
  if (last && last.title === draft.title && last.content === draft.content) return;
  all.push({ ...draft, savedAt: Date.now() });
  // Per memo: keep the newest PER_MEMO.
  let extra = mine.length + 1 - PER_MEMO;
  let list = all.filter((d) => !(d.threadId === draft.threadId && extra-- > 0));
  // Overall: keep the newest TOTAL.
  list.sort((a, b) => a.savedAt - b.savedAt);
  list = list.slice(Math.max(0, list.length - TOTAL));
  writeAll(list);
}

export function clearDrafts(threadId: string) {
  const all = readAll();
  if (all.some((d) => d.threadId === threadId)) writeAll(all.filter((d) => d.threadId !== threadId));
}

export function removeDraft(threadId: string, savedAt: number) {
  writeAll(readAll().filter((d) => !(d.threadId === threadId && d.savedAt === savedAt)));
}

export function onDraftsChanged(fn: () => void) {
  window.addEventListener(EVENT, fn);
  const onStorage = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", onStorage);
  };
}
