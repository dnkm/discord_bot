import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { currentUser, isSuperAdmin, requireGuildMember } from "./access";

/** A lock lasts this long without a heartbeat (the editor sends one every 30 s). */
export const LOCK_TTL_MS = 90_000;

async function findLock(ctx: QueryCtx | MutationCtx, threadId: string) {
  return await ctx.db
    .query("editLocks")
    .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
    .unique();
}

async function memoGuild(ctx: QueryCtx | MutationCtx, threadId: string) {
  const memo = await ctx.db
    .query("memos")
    .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
    .unique();
  if (memo === null) throw new Error("This memo no longer exists.");
  return memo.guildId;
}

/**
 * Who holds the edit lock. The client compares expiresAt with its own clock,
 * so an abandoned lock frees itself without anyone polling.
 */
export const get = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    const user = await currentUser(ctx);
    if (user === null) return null;
    const lock = await findLock(ctx, threadId);
    if (lock === null) return null;
    return { name: lock.name, expiresAt: lock.expiresAt, mine: lock.userId === user._id };
  },
});

/** Take the lock (or renew our own). Fails with the holder's name if someone else has it. */
export const acquire = mutation({
  args: { threadId: v.string(), force: v.optional(v.boolean()) },
  returns: v.union(
    v.object({ ok: v.literal(true) }),
    v.object({ ok: v.literal(false), name: v.string() }),
  ),
  handler: async (ctx, { threadId, force }) => {
    const user = await requireGuildMember(ctx, await memoGuild(ctx, threadId));
    const now = Date.now();
    const lock = await findLock(ctx, threadId);
    const heldByOther = lock !== null && lock.userId !== user._id && lock.expiresAt > now;
    if (heldByOther && !(force && isSuperAdmin(user))) {
      return { ok: false as const, name: lock.name };
    }
    const fields = { userId: user._id, name: user.name, expiresAt: now + LOCK_TTL_MS };
    if (lock === null) await ctx.db.insert("editLocks", { threadId, ...fields });
    else await ctx.db.patch(lock._id, fields);
    return { ok: true as const };
  },
});

/** Drop our lock (after saving or cancelling). */
export const release = mutation({
  args: { threadId: v.string() },
  returns: v.null(),
  handler: async (ctx, { threadId }) => {
    const user = await currentUser(ctx);
    const lock = await findLock(ctx, threadId);
    if (user !== null && lock !== null && lock.userId === user._id) await ctx.db.delete(lock._id);
    return null;
  },
});
