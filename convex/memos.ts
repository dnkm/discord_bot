import { mutation, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { requireMember } from "./users";

export const get = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    await requireMember(ctx);
    return await ctx.db
      .query("memos")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .unique();
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireMember(ctx);
    const memos = await ctx.db.query("memos").order("desc").take(100);
    return memos
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(({ threadId, title, updatedAt, updatedBy }) => ({
        threadId,
        title,
        updatedAt,
        updatedBy,
      }));
  },
});

/**
 * Turn-based editing: if the version I started editing from (baseVersion)
 * differs from the stored one, someone saved first, so report a conflict instead of overwriting.
 */
// One thread notice per burst of saves: sent this long after the last save.
const NOTICE_DELAY_MS = 60_000;

async function scheduleNotice(ctx: MutationCtx, threadId: string, version: number) {
  // Only memos keyed by a Discord channel/thread ID (numeric) get notices.
  if (!/^\d{15,25}$/.test(threadId)) return;
  await ctx.scheduler.runAfter(NOTICE_DELAY_MS, internal.discord.notifyThread, {
    threadId,
    version,
  });
}

export const save = mutation({
  args: {
    threadId: v.string(),
    title: v.string(),
    content: v.string(),
    baseVersion: v.number(),
  },
  handler: async (ctx, args) => {
    const author = (await requireMember(ctx)).name;
    const now = Date.now();
    const existing = await ctx.db
      .query("memos")
      .withIndex("by_threadId", (q) => q.eq("threadId", args.threadId))
      .unique();

    if (!existing) {
      if (args.baseVersion !== 0) return { ok: false as const, currentVersion: 0 };
      await ctx.db.insert("memos", {
        threadId: args.threadId,
        title: args.title,
        content: args.content,
        version: 1,
        updatedAt: now,
        updatedBy: author,
      });
      await scheduleNotice(ctx, args.threadId, 1);
      return { ok: true as const, version: 1 };
    }

    if (existing.version !== args.baseVersion) {
      return { ok: false as const, currentVersion: existing.version };
    }

    // Keep the previous content in history
    await ctx.db.insert("revisions", {
      threadId: existing.threadId,
      version: existing.version,
      title: existing.title,
      content: existing.content,
      updatedAt: existing.updatedAt,
      updatedBy: existing.updatedBy,
    });

    const version = existing.version + 1;
    await ctx.db.patch(existing._id, {
      title: args.title,
      content: args.content,
      version,
      updatedAt: now,
      updatedBy: author,
    });
    await scheduleNotice(ctx, args.threadId, version);
    return { ok: true as const, version };
  },
});

export const revisions = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    await requireMember(ctx);
    return await ctx.db
      .query("revisions")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .order("desc")
      .take(30);
  },
});
