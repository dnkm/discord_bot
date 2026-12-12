import { useEffect, useMemo, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeFluent from "./emoji/rehypeFluent";
import FluentEmoji from "./emoji/FluentEmoji";
import { remarkChanged } from "./seen";

/**
 * Renders a memo. With `seen`, blocks that weren't in it are highlighted as new;
 * `onBlocks` receives the fingerprints of every block after each render (see seen.ts).
 */
export default function Markdown({
  text,
  seen,
  onBlocks,
}: {
  text: string;
  seen?: Set<string> | null;
  onBlocks?: (blocks: string[]) => void;
}) {
  const prints = useRef<string[]>([]);
  const remarkPlugins = useMemo(
    () => [
      remarkGfm,
      [remarkChanged, { seen: seen ?? null, onBlocks: (b: string[]) => (prints.current = b) }] as const,
    ],
    [seen],
  );
  useEffect(() => {
    onBlocks?.(prints.current);
  }, [text, seen, onBlocks]);

  return (
    <div className="markdown">
      {text.trim() ? (
        <ReactMarkdown
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          remarkPlugins={remarkPlugins as any}
          rehypePlugins={[rehypeFluent]}
          components={{
            img: ({ node: _node, className, alt, ...props }) =>
              className === "fluent-emoji" && alt ? (
                <FluentEmoji emoji={alt} />
              ) : (
                <img className={className} alt={alt} {...props} />
              ),
          }}
        >
          {text}
        </ReactMarkdown>
      ) : (
        <p className="muted">This memo is empty. Click "Edit" to start writing.</p>
      )}
    </div>
  );
}
