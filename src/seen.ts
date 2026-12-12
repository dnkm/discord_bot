/**
 * "Changed since you last read it": for each memo, this browser remembers a fingerprint of
 * every block (paragraph, heading, list item, table…) it has shown. Blocks whose fingerprint
 * wasn't there last time get highlighted. Kept in localStorage for the 50 latest memos.
 */
const KEY = "memo.seen";
const MAX_MEMOS = 50;

type Store = Record<string, { at: number; blocks: string[] }>;

function read(): Store {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** Short, stable fingerprint of a block's text (whitespace-insensitive). */
export function fingerprint(text: string): string {
  const s = text.replace(/\s+/g, " ").trim();
  let h1 = 0x811c9dc5;
  let h2 = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = (Math.imul(h2, 31) + c) | 0;
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}

/** What was seen last time, or null on the first visit. */
export function loadSeen(threadId: string): Set<string> | null {
  const entry = read()[threadId];
  return entry ? new Set(entry.blocks) : null;
}

export function storeSeen(threadId: string, blocks: string[]) {
  const store = read();
  store[threadId] = { at: Date.now(), blocks };
  const ids = Object.keys(store).sort((a, b) => store[b].at - store[a].at);
  for (const id of ids.slice(MAX_MEMOS)) delete store[id];
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // best effort
  }
}

/** Top-level blocks of a markdown text (list items count separately), as plain text slices. */
type MdNode = {
  type: string;
  children?: MdNode[];
  position?: { start: { offset?: number }; end: { offset?: number } };
  data?: { hProperties?: Record<string, unknown> };
};

function blockNodes(root: MdNode): MdNode[] {
  const out: MdNode[] = [];
  for (const node of root.children ?? []) {
    if (node.type === "list") out.push(...(node.children ?? []));
    else out.push(node);
  }
  return out;
}

function slice(source: string, node: MdNode) {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  return start === undefined || end === undefined ? "" : source.slice(start, end);
}

/**
 * Remark plugin: mark blocks not in `seen` with class "changed-block", and report the
 * fingerprints of all blocks through `onBlocks`.
 */
export function remarkChanged(options: {
  seen: Set<string> | null;
  onBlocks?: (blocks: string[]) => void;
}) {
  return (tree: MdNode, file: { value: unknown }) => {
    const source = String(file.value);
    const prints: string[] = [];
    for (const node of blockNodes(tree)) {
      const print = fingerprint(slice(source, node));
      prints.push(print);
      if (options.seen && !options.seen.has(print)) {
        node.data = node.data ?? {};
        const props = (node.data.hProperties = node.data.hProperties ?? {});
        props.className = [...((props.className as string[] | undefined) ?? []), "changed-block"];
      }
    }
    options.onBlocks?.(prints);
  };
}
