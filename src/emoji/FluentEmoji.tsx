import { useState } from "react";
import { fluentUrls } from "./fluent";

/** A Fluent Emoji image that falls back to the plain emoji if no image loads. */
export default function FluentEmoji({ emoji }: { emoji: string }) {
  const urls = fluentUrls(emoji);
  const [i, setI] = useState(0);
  if (i >= urls.length) return <>{emoji}</>;
  return (
    <img
      className="fluent-emoji"
      src={urls[i]}
      alt={emoji}
      title={emoji}
      draggable={false}
      onError={() => setI((n) => n + 1)}
    />
  );
}
