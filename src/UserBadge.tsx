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
      title="로그아웃"
      onClick={() => {
        if (window.confirm("로그아웃할까요?")) void signOut();
      }}
    >
      <img src={me.avatarUrl} alt="" />
      <span>{me.name}</span>
    </button>
  );
}
