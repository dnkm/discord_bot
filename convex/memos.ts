import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const get = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    return await ctx.db
      .query("memos")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .unique();
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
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
 * 번갈아 편집하는 방식: 내가 편집을 시작한 버전(baseVersion)이
 * 지금 저장된 버전과 다르면 누가 먼저 저장한 것이므로 덮어쓰지 않고 충돌을 알려준다.
 */
export const save = mutation({
  args: {
    threadId: v.string(),
    title: v.string(),
    content: v.string(),
    baseVersion: v.number(),
    author: v.string(),
  },
  handler: async (ctx, args) => {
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
        updatedBy: args.author,
      });
      return { ok: true as const, version: 1 };
    }

    if (existing.version !== args.baseVersion) {
      return { ok: false as const, currentVersion: existing.version };
    }

    // 이전 내용을 기록으로 남긴다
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
      updatedBy: args.author,
    });
    return { ok: true as const, version };
  },
});

export const revisions = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    return await ctx.db
      .query("revisions")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .order("desc")
      .take(30);
  },
});
