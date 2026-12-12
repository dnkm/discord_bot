/** Turning memo markdown into a Discord chat message. Pure functions, no Convex imports. */

const DISCORD_LIMIT = 2000;

/**
 * Discord chat has no tables, so table blocks go in a code block, where the
 * aligned columns from Format line up in the monospace font. Headings deeper
 * than ### aren't supported either, so they become bold lines. Images and
 * task boxes are rewritten by inlineForDiscord.
 */
export function toDiscordMarkdown(md: string): string {
  const out: string[] = [];
  let inFence = false;
  let inTable = false;
  for (const line of md.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const isTableLine = !inFence && /^\s*\|/.test(line);
    if (isTableLine && !inTable) out.push("```");
    if (!isTableLine && inTable) out.push("```");
    inTable = isTableLine;
    if (inFence || isTableLine) {
      out.push(line);
      continue;
    }
    const deepHeading = line.match(/^#{4,6}\s+(.*)$/);
    out.push(deepHeading ? `**${deepHeading[1]}**` : inlineForDiscord(line));
  }
  if (inTable) out.push("```");
  return out.join("\n").trim();
}

/**
 * Discord doesn't render ![alt](url). Show it as "🖼️ Image: url" instead; Discord
 * then previews the image under the message. Task list boxes become ☐ / ☑.
 */
function inlineForDiscord(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (_, alt: string, url: string) =>
      alt.trim() ? `🖼️ ${alt.trim()}: ${url}` : `🖼️ Image: ${url}`,
    )
    .replace(/^(\s*[-*+]\s+)\[ \]\s/, "$1☐ ")
    .replace(/^(\s*[-*+]\s+)\[[xX]\]\s/, "$1☑ ");
}

/** A memo as one Discord message: title, body (cut to fit) and a link to the full memo. */
export function renderForDiscord(
  title: string,
  content: string,
  url: string,
  byline?: string,
): string {
  const head = `📝 **${title || "(Untitled)"}**${byline ? ` · ${byline}` : ""}\n`;
  let body = toDiscordMarkdown(content) || "_(empty)_";
  const full = `${head}${body}\n\n<${url}>`;
  if (full.length <= DISCORD_LIMIT) return full;

  const tail = `\n…\n\nRead the rest: <${url}>`;
  const room = DISCORD_LIMIT - head.length - tail.length - 4;
  body = body.slice(0, room);
  const lastBreak = body.lastIndexOf("\n");
  if (lastBreak > room / 2) body = body.slice(0, lastBreak);
  // Close a code block that the cut left open.
  if ((body.match(/```/g) ?? []).length % 2 === 1) body += "\n```";
  return `${head}${body}${tail}`;
}

