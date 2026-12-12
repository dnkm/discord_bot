import { useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../convex/_generated/api";

export default function UserBadge() {
  const me = useQuery(api.users.me);
  const { signOut } = useAuthActions();
  if (!me) return null;
  return (
    <button
      className="user-badge"
      title="Sign out"
      onClick={() => {
        if (window.confirm("Sign out?")) void signOut();
      }}
    >
      <img src={me.avatarUrl} alt="" />
      <span>{me.name}</span>
    </button>
  );
}
