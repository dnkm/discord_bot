import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { vDiscordProfile } from "@convex-dev/auth/methods/discord/server";
import {
  internalMutation,
  internalQuery,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";

const vMethod = v.object({ name: v.literal("discord"), profile: vDiscordProfile });

export const createUser = internalMutation({
  args: { method: vMethod },
  returns: v.id("users"),
  handler: async (ctx, { method }) => {
    const { id, name, avatarUrl } = method.profile;
    // 봇의 /memo 명령으로 이미 확인된 사람이면 바로 멤버로 인정
    const known = await ctx.db
      .query("knownMembers")
      .withIndex("by_discordId", (q) => q.eq("discordId", id))
      .unique();
    return await ctx.db.insert("users", {
      discordId: id,
      name,
      avatarUrl,
      isMember: known !== null,
    });
  },
});

/** 로그인할 때마다 이름과 프로필 사진을 최신으로 맞춘다. */
export const onSignIn = internalMutation({
  args: { method: vMethod, userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { method, userId }) => {
    await ctx.db.patch("users", userId, {
      name: method.profile.name,
      avatarUrl: method.profile.avatarUrl,
    });
    return null;
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get("users", userId);
    if (user === null) return null;
    return { name: user.name, avatarUrl: user.avatarUrl, isMember: user.isMember };
  },
});

/** 액션에서 부르는 용도: 지금 로그인한 사람의 user 문서 (로그인 정보는 액션에서 그대로 넘어온다). */
export const currentUser = internalQuery({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    return userId === null ? null : await ctx.db.get("users", userId);
  },
});

export const setMember = internalMutation({
  args: { userId: v.id("users"), isMember: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, isMember }) => {
    await ctx.db.patch("users", userId, { isMember });
    return null;
  },
});

/** 회사 서버 멤버로 확인된 로그인 사용자만 통과. 아니면 에러. */
export async function requireMember(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) throw new Error("로그인이 필요해요.");
  const user = await ctx.db.get("users", userId);
  if (user === null || !user.isMember) throw new Error("회사 디스코드 서버 멤버만 볼 수 있어요.");
  return user;
}
