import data from "./emojis.json";

/** [emoji, shortcodes, label], in Unicode order (smileys first). */
type Entry = [string, string[], string];
const EMOJIS = data as Entry[];

const byCode = new Map<string, string>();
for (const [emoji, codes] of EMOJIS) for (const c of codes) if (!byCode.has(c)) byCode.set(c, emoji);

/** The emoji for an exact shortcode like "smile" or "+1". */
export function emojiForCode(code: string): string | undefined {
  return byCode.get(code.toLowerCase());
}

export type EmojiHit = { emoji: string; code: string };

/** Shortcode matches for a partial query: exact, then prefix, then substring; label words last. */
export function searchEmoji(query: string, limit = 8): EmojiHit[] {
  const q = query.toLowerCase();
  const exact: EmojiHit[] = [];
  const prefix: EmojiHit[] = [];
  const inside: EmojiHit[] = [];
  const label: EmojiHit[] = [];
  for (const [emoji, codes, name] of EMOJIS) {
    let best: [number, string] | null = null;
    for (const c of codes) {
      const rank = c === q ? 0 : c.startsWith(q) ? 1 : c.includes(q) ? 2 : -1;
      if (rank >= 0 && (best === null || rank < best[0])) best = [rank, c];
    }
    if (best) [exact, prefix, inside][best[0]].push({ emoji, code: best[1] });
    else if (name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q))) {
      label.push({ emoji, code: codes[0] });
    }
  }
  const shortFirst = (a: EmojiHit, b: EmojiHit) => a.code.length - b.code.length;
  return [...exact, ...prefix.sort(shortFirst), ...inside.sort(shortFirst), ...label].slice(0, limit);
}
