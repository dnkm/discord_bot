import { v } from "convex/values";
import { vDiscordProfile } from "@convex-dev/auth/methods/discord/server";
import { internalMutation, internalQuery, query } from "./_generated/server";
import { addGuildMember, currentUser as loadCurrentUser, isSuperAdmin } from "./access";

const vMethod = v.object({ name: v.literal("discord"), profile: vDiscordProfile });

export const createUser = internalMutation({
  args: { method: vMethod },
  returns: v.id("users"),
  handler: async (ctx, { method }) => {
    const { id, name, avatarUrl } = method.profile;
    return await ctx.db.insert("users", { discordId: id, name, avatarUrl });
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
    const user = await loadCurrentUser(ctx);
    if (user === null) return null;
    return { name: user.name, avatarUrl: user.avatarUrl, isSuperAdmin: isSuperAdmin(user) };
  },
});

/** For actions: the signed-in user's document (auth carries over from the action). */
export const currentUser = internalQuery({
  args: {},
  handler: async (ctx) => loadCurrentUser(ctx),
});

export const addMember = internalMutation({
  args: { discordId: v.string(), guildId: v.string() },
  returns: v.null(),
  handler: async (ctx, { discordId, guildId }) => {
    await addGuildMember(ctx, discordId, guildId);
    return null;
  },
});
