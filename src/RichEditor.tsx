import { useEffect, useRef } from "react";
import { Crepe } from "@milkdown/crepe";
import { $prose } from "@milkdown/kit/utils";
import { emojiAutocomplete } from "./emoji/autocomplete";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame-dark.css";

/**
 * WYSIWYG markdown editor (Milkdown Crepe). The text is stored as markdown.
 * Type "/" for the block menu; select text for the formatting toolbar.
 * The parent remounts it (key) when the starting text changes.
 */
export default function RichEditor({
  markdown,
  onChange,
  onParseError,
  uploadImage,
}: {
  markdown: string;
  onChange: (markdown: string) => void;
  onParseError: (error: string) => void;
  uploadImage: (file: File) => Promise<string>;
}) {
  const root = useRef<HTMLDivElement>(null);
  // Latest callbacks without recreating the editor.
  const handlers = useRef({ onChange, onParseError, uploadImage });
  useEffect(() => {
    handlers.current = { onChange, onParseError, uploadImage };
  });

  useEffect(() => {
    if (!root.current) return;
    const upload = (file: File) => handlers.current.uploadImage(file);
    const crepe = new Crepe({
      root: root.current,
      defaultValue: markdown,
      features: { [Crepe.Feature.Latex]: false, [Crepe.Feature.AI]: false },
      featureConfigs: {
        [Crepe.Feature.Placeholder]: { text: "Start writing… type / for blocks", mode: "doc" },
        [Crepe.Feature.ImageBlock]: { onUpload: upload, inlineOnUpload: upload, blockOnUpload: upload },
      },
    });
    crepe.editor.use($prose(() => emojiAutocomplete()));
    crepe.on((listener) => {
      listener.markdownUpdated((_ctx, md, prev) => {
        if (md !== prev) handlers.current.onChange(md);
      });
    });
    const ready = crepe.create().catch((e: unknown) => {
      handlers.current.onParseError(e instanceof Error ? e.message : String(e));
    });
    return () => {
      void ready.then(() => crepe.destroy());
    };
    // Created once per mount; the parent changes `key` to start over with new text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={root} className="rich-editor" />;
}
