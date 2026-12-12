import { Plugin, PluginKey, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { emojiForCode, searchEmoji, type EmojiHit } from "./search";
import { fluentImg } from "./fluent";

/**
 * Discord-style emoji shortcodes for ProseMirror:
 * - typing ":smi" opens a list of matches (↑/↓ to move, Enter/Tab to pick, Esc to close)
 * - typing a complete ":smile:" turns into 😄 right away
 */
const key = new PluginKey("emoji-autocomplete");
const QUERY = /(?:^|[\s(])(:([a-z0-9_+-]{2,32}))$/i;

type Match = { from: number; to: number; query: string };

function findQuery(state: EditorState): Match | null {
  const { selection } = state;
  if (!selection.empty) return null;
  const $pos = selection.$from;
  if ($pos.parent.type.spec.code) return null; // not inside code blocks
  const before = $pos.parent.textBetween(Math.max(0, $pos.parentOffset - 40), $pos.parentOffset, undefined, "￼");
  const m = before.match(QUERY);
  if (!m) return null;
  return { from: $pos.pos - m[1].length, to: $pos.pos, query: m[2] };
}

export function emojiAutocomplete(): Plugin {
  let popup: HTMLDivElement | null = null;
  let hits: EmojiHit[] = [];
  let index = 0;
  let match: Match | null = null;
  let dismissedAt: number | null = null; // Esc closes the list until the query position changes

  const close = () => {
    popup?.remove();
    popup = null;
    hits = [];
    match = null;
  };

  const pick = (view: EditorView, hit: EmojiHit) => {
    if (!match) return;
    view.dispatch(view.state.tr.insertText(hit.emoji, match.from, match.to));
    close();
    view.focus();
  };

  const render = (view: EditorView) => {
    if (!match) return;
    if (!popup) {
      popup = document.createElement("div");
      popup.className = "emoji-popup";
      popup.addEventListener("mousedown", (e) => e.preventDefault()); // keep editor focus
      document.body.appendChild(popup);
    }
    popup.replaceChildren(
      ...hits.map((hit, i) => {
        const row = document.createElement("div");
        row.className = "emoji-row" + (i === index ? " active" : "");
        row.append(fluentImg(hit.emoji, "emoji-row-img"));
        const label = document.createElement("span");
        label.textContent = `:${hit.code}:`;
        row.append(label);
        row.addEventListener("mouseenter", () => {
          index = i;
          render(view);
        });
        row.addEventListener("click", () => pick(view, hit));
        return row;
      }),
    );
    const coords = view.coordsAtPos(match.from);
    popup.style.left = `${coords.left + window.scrollX}px`;
    popup.style.top = `${coords.bottom + window.scrollY + 4}px`;
  };

  return new Plugin({
    key,
    view: () => ({
      update(view) {
        const next = findQuery(view.state);
        if (!next || next.from === dismissedAt) {
          if (!next) dismissedAt = null;
          close();
          return;
        }
        if (!match || match.query !== next.query || match.from !== next.from) index = 0;
        match = next;
        hits = searchEmoji(next.query);
        if (hits.length === 0) {
          popup?.remove();
          popup = null;
          return;
        }
        render(view);
      },
      destroy: close,
    }),
    props: {
      handleKeyDown(view, event) {
        if (!popup || hits.length === 0) return false;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          const step = event.key === "ArrowDown" ? 1 : -1;
          index = (index + step + hits.length) % hits.length;
          render(view);
          return true;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          pick(view, hits[index]);
          return true;
        }
        if (event.key === "Escape") {
          dismissedAt = match?.from ?? null;
          close();
          return true;
        }
        return false;
      },
      // ":smile" + ":" → 😄
      handleTextInput(view, from, to, text) {
        if (text !== ":") return false;
        const m = findQuery(view.state);
        if (!m || m.to !== from) return false;
        const emoji = emojiForCode(m.query);
        if (!emoji) return false;
        view.dispatch(view.state.tr.insertText(emoji, m.from, to));
        return true;
      },
    },
  });
}
