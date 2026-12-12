import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      {text.trim() ? (
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
      ) : (
        <p className="muted">비어 있어요. "편집"을 눌러 내용을 써 보세요.</p>
      )}
    </div>
  );
}
