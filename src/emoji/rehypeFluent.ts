import emojiRegex from "emoji-regex";

/** Minimal hast shapes, to avoid a dependency on @types/hast. */
type Text = { type: "text"; value: string };
type Element = {
  type: "element";
  tagName: string;
  properties: Record<string, unknown>;
  children: Node[];
};
type Node = Text | Element | { type: string; children?: Node[] };

const SKIP = new Set(["code", "pre"]);

/** Rehype plugin: wrap each emoji in <img class="fluent-emoji" alt=emoji> (outside code). */
export default function rehypeFluent() {
  const visit = (node: Node) => {
    if (!("children" in node) || !node.children) return;
    if (node.type === "element" && SKIP.has((node as Element).tagName)) return;
    const out: Node[] = [];
    for (const child of node.children) {
      if (child.type !== "text") {
        visit(child);
        out.push(child);
        continue;
      }
      const value = (child as Text).value;
      let last = 0;
      for (const m of value.matchAll(emojiRegex())) {
        if (m.index! > last) out.push({ type: "text", value: value.slice(last, m.index) });
        out.push({
          type: "element",
          tagName: "img",
          properties: { className: ["fluent-emoji"], alt: m[0] },
          children: [],
        });
        last = m.index! + m[0].length;
      }
      if (last < value.length) out.push({ type: "text", value: value.slice(last) });
    }
    node.children = out;
  };
  return (tree: Node) => visit(tree);
}
