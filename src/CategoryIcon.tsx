import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import FluentEmoji from "./emoji/FluentEmoji";
import { emojiForCode } from "./emoji/search";
import { guessIcon } from "./categoryNames";

/**
 * The category's emoji as a Fluent 3D image. Super admins can click it to choose another.
 */
export default function CategoryIcon({
  icon,
  name,
  editable,
  guildId,
  categoryId,
  className,
}: {
  icon: string | null;
  name: string | null;
  editable?: boolean;
  guildId?: string;
  categoryId?: string;
  className?: string;
}) {
  const setIcon = useMutation(api.admin.setCategoryIcon);
  const emoji = icon ?? guessIcon(name);
  const image = (
    <span className={`category-icon ${className ?? ""}`}>
      <FluentEmoji emoji={emoji} />
    </span>
  );
  if (!editable || guildId === undefined || categoryId === undefined) return image;
  return (
    <button
      className="icon-button"
      title="Change this category's icon"
      onClick={() => {
        const input = window.prompt(
          "Emoji for this category. Paste an emoji or type a code like :books:. Leave empty to pick automatically.",
          icon ?? "",
        );
        if (input === null) return;
        const code = input.trim().match(/^:?([a-z0-9_+-]+):?$/i);
        const value = code ? emojiForCode(code[1]) : input.trim();
        if (code && !value) {
          window.alert(`Unknown emoji code "${input.trim()}".`);
          return;
        }
        void setIcon({ guildId, categoryId, icon: value ?? "" });
      }}
    >
      {image}
    </button>
  );
}
