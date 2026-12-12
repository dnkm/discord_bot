import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeFluent from "./emoji/rehypeFluent";
import FluentEmoji from "./emoji/FluentEmoji";

export default function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      {text.trim() ? (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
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
