export function timeAgo(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "방금 전";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}시간 전`;
  return new Date(ts).toLocaleString("ko-KR");
}

const NAME_KEY = "memo.authorName";
export function getAuthorName(): string {
  return localStorage.getItem(NAME_KEY) ?? "";
}
export function setAuthorName(name: string) {
  localStorage.setItem(NAME_KEY, name);
}
