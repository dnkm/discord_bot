import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { currentUser, requireGuildMember } from "./access";
import { findMemo } from "./memos";

/** A viewer counts as gone this long after their last heartbeat (the page sends one every 20 s). */
const VIEWER_TTL_MS = 50_000;

/** Who has this memo open. The client drops entries whose expiresAt has passed. */
export const viewers = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    const user = await currentUser(ctx);
    if (user === null) return [];
    const rows = await ctx.db
      .query("viewers")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .collect();
    return rows.map((r) => ({
      userId: r.userId,
      name: r.name,
      avatarUrl: r.avatarUrl,
      expiresAt: r.expiresAt,
      me: r.userId === user._id,
    }));
  },
});

/** "I'm looking at this memo." Also clears out viewers who left without saying so. */
export const heartbeat = mutation({
  args: { threadId: v.string() },
  returns: v.null(),
  handler: async (ctx, { threadId }) => {
    const memo = await findMemo(ctx, threadId);
    if (memo === null) return null;
    const user = await requireGuildMember(ctx, memo.guildId);
    const now = Date.now();
    const rows = await ctx.db
      .query("viewers")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .collect();
    for (const r of rows) if (r.expiresAt < now && r.userId !== user._id) await ctx.db.delete(r._id);
    const mine = rows.find((r) => r.userId === user._id);
    const expiresAt = now + VIEWER_TTL_MS;
    if (mine) await ctx.db.patch(mine._id, { expiresAt, name: user.name, avatarUrl: user.avatarUrl });
    else
      await ctx.db.insert("viewers", {
        threadId,
        userId: user._id,
        name: user.name,
        avatarUrl: user.avatarUrl,
        expiresAt,
      });
    return null;
  },
});

/** "I closed the memo." */
export const leave = mutation({
  args: { threadId: v.string() },
  returns: v.null(),
  handler: async (ctx, { threadId }) => {
    const user = await currentUser(ctx);
    if (user === null) return null;
    const mine = await ctx.db
      .query("viewers")
      .withIndex("by_threadId_userId", (q) => q.eq("threadId", threadId).eq("userId", user._id))
      .unique();
    if (mine !== null) await ctx.db.delete(mine._id);
    return null;
  },
});
