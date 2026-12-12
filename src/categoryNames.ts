import { emojiForCode } from "./emoji/search";

/** Common category words, checked before plain shortcode matches. */
const KEYWORDS: Record<string, string> = {
  teacher: "🧑‍🏫", teaching: "🧑‍🏫", tutor: "🧑‍🏫", instructor: "🧑‍🏫",
  student: "🎓", class: "🏫", classes: "🏫", school: "🏫", lesson: "📚", course: "📚", curriculum: "📚",
  admin: "🗂️", administration: "🗂️", office: "🏢", staff: "👥", team: "👥", hr: "🤝",
  general: "💬", chat: "💬", discussion: "💬", talk: "💬", random: "🎲", lounge: "🛋️",
  meeting: "📅", meetings: "📅", schedule: "📅", calendar: "📅", event: "🎉", events: "🎉",
  notice: "📢", notices: "📢", announcement: "📢", announcements: "📢", news: "📰",
  dev: "💻", development: "💻", engineering: "💻", tech: "💻", it: "💻", bot: "🤖",
  design: "🎨", marketing: "📣", sales: "💼", finance: "💰", money: "💰", billing: "💳", accounting: "🧾",
  project: "🚀", projects: "🚀", idea: "💡", ideas: "💡", todo: "✅", task: "✅", tasks: "✅",
  support: "🛟", help: "🛟", parent: "👪", parents: "👪", family: "👪", archive: "🗄️", docs: "📄",
  uncategorized: "🗃️", voice: "🔊", music: "🎵", game: "🎮", games: "🎮",
};

/** A best guess at a fitting emoji from a category name like "Teachers" or "📚 Lessons". */
export function guessIcon(name: string | null): string {
  if (!name) return "📁";
  // A name that starts with an emoji already has its icon.
  const lead = name.match(/^\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic})*/u);
  if (lead) return lead[0];
  const words = name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  for (const w of words) {
    const hit = KEYWORDS[w] ?? KEYWORDS[w.replace(/s$/, "")];
    if (hit) return hit;
  }
  for (const w of words) {
    if (w.length < 3) continue;
    const hit = emojiForCode(w) ?? emojiForCode(w.replace(/s$/, ""));
    if (hit) return hit;
  }
  return "📁";
}

/** Strip a leading emoji from a category name when it is shown next to the icon. */
export function plainName(name: string | null): string | null {
  return name?.replace(/^\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic})*\s*[-|·]?\s*/u, "") || name;
}
