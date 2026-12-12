import { useEffect, useState } from "react";

/** Memos this browser opened recently, newest first. Kept in localStorage. */
export type RecentMemo = { threadId: string; title: string; openedAt: number };

const KEY = "memo.recent";
const MAX = 5;
const EVENT = "memo-recent-changed";

export function readRecent(): RecentMemo[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function rememberMemo(threadId: string, title: string) {
  const list = readRecent().filter((m) => m.threadId !== threadId);
  list.unshift({ threadId, title, openedAt: Date.now() });
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX + 1)));
  window.dispatchEvent(new Event(EVENT));
}

export function forgetMemo(threadId: string) {
  localStorage.setItem(KEY, JSON.stringify(readRecent().filter((m) => m.threadId !== threadId)));
  window.dispatchEvent(new Event(EVENT));
}

/** Recent memos, updated live across tabs. Excludes the memo being viewed. */
export function useRecent(exclude?: string): RecentMemo[] {
  const [list, setList] = useState(readRecent);
  useEffect(() => {
    const update = () => setList(readRecent());
    window.addEventListener(EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return list.filter((m) => m.threadId !== exclude).slice(0, MAX);
}
