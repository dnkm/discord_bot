import { getAuthUserId } from "@convex-dev/auth/server";
import { env, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";

function csv(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Servers the app works in. Empty means any server the bot is in. */
export function allowedGuildIds(): string[] {
  return [...csv(env.DISCORD_GUILD_IDS), ...csv(env.DISCORD_GUILD_ID)];
}

export function isGuildAllowed(guildId: string): boolean {
  const allowed = allowedGuildIds();
  return allowed.length === 0 || allowed.includes(guildId);
}

export function isSuperAdmin(user: Doc<"users"> | null): boolean {
  return user !== null && csv(env.SUPER_ADMIN_DISCORD_IDS).includes(user.discordId);
}

export async function currentUser(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  return userId === null ? null : await ctx.db.get("users", userId);
}

export async function isGuildMember(
  ctx: QueryCtx | MutationCtx,
  user: Doc<"users">,
  guildId: string,
): Promise<boolean> {
  if (isSuperAdmin(user)) return true;
  const row = await ctx.db
    .query("guildMembers")
    .withIndex("by_discordId_guildId", (q) =>
      q.eq("discordId", user.discordId).eq("guildId", guildId),
    )
    .unique();
  return row !== null;
}

/** Throws unless the caller is signed in and a confirmed member of the server. */
export async function requireGuildMember(ctx: QueryCtx | MutationCtx, guildId: string) {
  const user = await currentUser(ctx);
  if (user === null) throw new Error("Please sign in.");
  if (!(await isGuildMember(ctx, user, guildId))) {
    throw new Error("Only members of this Discord server can access this memo.");
  }
  return user;
}

export async function requireSuperAdmin(ctx: QueryCtx | MutationCtx) {
  const user = await currentUser(ctx);
  if (!isSuperAdmin(user)) throw new Error("Super admin only.");
  return user!;
}

export async function addGuildMember(ctx: MutationCtx, discordId: string, guildId: string) {
  const row = await ctx.db
    .query("guildMembers")
    .withIndex("by_discordId_guildId", (q) => q.eq("discordId", discordId).eq("guildId", guildId))
    .unique();
  if (row === null) await ctx.db.insert("guildMembers", { discordId, guildId });
}
