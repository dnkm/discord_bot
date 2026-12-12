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
    // Already confirmed via /memo: member right away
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

/** Keep name and avatar fresh on every sign-in. */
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

/** For actions: the signed-in user's document (auth carries over from the action). */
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

/** Throws unless the caller is signed in and a confirmed server member. */
export async function requireMember(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) throw new Error("Please sign in.");
  const user = await ctx.db.get("users", userId);
  if (user === null || !user.isMember) throw new Error("Only members of the company Discord server can access memos.");
  return user;
}
