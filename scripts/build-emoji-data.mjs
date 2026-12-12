// Builds src/emoji/emojis.json from Emojibase: one entry per emoji (no skin tones)
// with Discord-style shortcodes (GitHub + Slack/iamcal names, which Discord largely shares).
// Run after upgrading emojibase-data: node scripts/build-emoji-data.mjs
import { readFileSync, writeFileSync } from "node:fs";

const load = (p) => JSON.parse(readFileSync(new URL(`../node_modules/emojibase-data/en/${p}`, import.meta.url)));
const compact = load("compact.json");
const sets = [load("shortcodes/github.json"), load("shortcodes/iamcal.json"), load("shortcodes/emojibase.json")];

const out = [];
for (const e of [...compact].sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9))) {
  if (e.group === 2) continue; // skip "component" (skin tone swatches, hair pieces)
  const codes = new Set();
  for (const set of sets) {
    const v = set[e.hexcode];
    for (const c of Array.isArray(v) ? v : v ? [v] : []) codes.add(c);
  }
  if (codes.size === 0) continue;
  out.push([e.unicode, [...codes], e.label]);
}
writeFileSync(new URL("../src/emoji/emojis.json", import.meta.url), JSON.stringify(out));
console.log(`✔ ${out.length} emojis`);
