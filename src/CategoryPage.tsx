import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Centered } from "./Gate";
import { MembershipCheck } from "./Access";
import { Link } from "./Link";
import MemoList from "./MemoList";
import UserBadge from "./UserBadge";
import CategoryIcon from "./CategoryIcon";
import { plainName } from "./categoryNames";

/** The list members see: every memo in one Discord category. */
export default function CategoryPage({
  guildId,
  categoryId,
}: {
  guildId: string;
  categoryId: string;
}) {
  const data = useQuery(api.memos.listByCategory, { guildId, categoryId });
  const me = useQuery(api.users.me);
  if (data === undefined) return <Centered>Loading…</Centered>;
  if (data.status === "signed_out") return <Centered>Please sign in.</Centered>;
  if (data.status === "needs_check") return <MembershipCheck guildId={data.guildId} />;
  if (data.status === "not_found") return <Centered>Not found.</Centered>;

  const isAdmin = me?.isSuperAdmin ?? false;
  return (
    <div className="page">
      <header className="topbar">
        {isAdmin && (
          <Link className="back" to="/">
            ← All servers
          </Link>
        )}
        <h1 className="category-title">
          <CategoryIcon
            icon={data.categoryIcon}
            name={data.categoryName}
            editable={isAdmin}
            guildId={guildId}
            categoryId={categoryId}
            className="big"
          />
          {plainName(data.categoryName) ?? "Memos"}
        </h1>
        {isAdmin && data.guildName && <span className="muted">{data.guildName}</span>}
        <div className="spacer" />
        <UserBadge />
      </header>
      <main className="home">
        <MemoList memos={data.memos} canDelete={isAdmin} />
      </main>
    </div>
  );
}
