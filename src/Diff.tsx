import { diffLines, diffWordsWithSpace } from "diff";

type Line = { kind: "same" | "add" | "del"; text: string };

/** Unchanged lines kept around each change; longer unchanged runs are folded. */
const CONTEXT = 2;

function toLines(before: string, after: string): Line[] {
  const lines: Line[] = [];
  for (const part of diffLines(before, after)) {
    const kind = part.added ? "add" : part.removed ? "del" : "same";
    const text = part.value.endsWith("\n") ? part.value.slice(0, -1) : part.value;
    for (const t of text.split("\n")) lines.push({ kind, text: t });
  }
  return lines;
}

/** Word-level highlight when one removed line is directly replaced by one added line. */
function Words({ before, after, side }: { before: string; after: string; side: "add" | "del" }) {
  return (
    <>
      {diffWordsWithSpace(before, after).map((p, i) =>
        p.added ? (
          side === "add" ? <mark key={i}>{p.value}</mark> : null
        ) : p.removed ? (
          side === "del" ? <mark key={i}>{p.value}</mark> : null
        ) : (
          <span key={i}>{p.value}</span>
        ),
      )}
    </>
  );
}

/** Line diff of two markdown texts, GitHub-style: removed in red, added in green. */
export default function Diff({ before, after }: { before: string; after: string }) {
  const lines = toLines(before, after);
  if (!lines.some((l) => l.kind !== "same")) return <p className="muted">No text changes (title only, or formatting).</p>;

  // Which unchanged lines are near a change
  const near = lines.map((_, i) =>
    lines.slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1).some((l) => l.kind !== "same"),
  );
  const rows: React.ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.kind === "same" && !near[i]) {
      let j = i;
      while (j < lines.length && lines[j].kind === "same" && !near[j]) j++;
      rows.push(
        <div key={i} className="diff-fold">
          ⋯ {j - i} unchanged line{j - i === 1 ? "" : "s"}
        </div>,
      );
      i = j - 1;
      continue;
    }
    // A single removed line followed by a single added line: show word changes.
    const pairWith =
      l.kind === "del" && lines[i + 1]?.kind === "add" && lines[i - 1]?.kind !== "del" && lines[i + 2]?.kind !== "add"
        ? lines[i + 1].text
        : l.kind === "add" && lines[i - 1]?.kind === "del" && lines[i - 2]?.kind !== "del" && lines[i + 1]?.kind !== "add"
          ? lines[i - 1].text
          : null;
    rows.push(
      <div key={i} className={`diff-line diff-${l.kind}`}>
        <span className="diff-sign">{l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}</span>
        <span className="diff-text">
          {pairWith === null ? (
            l.text || " "
          ) : l.kind === "del" ? (
            <Words before={l.text} after={pairWith} side="del" />
          ) : (
            <Words before={pairWith} after={l.text} side="add" />
          )}
        </span>
      </div>,
    );
  }
  return <div className="diff">{rows}</div>;
}
