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
 * 번갈아 편집하는 방식: 내가 편집을 시작한 버전(baseVersion)이
 * 지금 저장된 버전과 다르면 누가 먼저 저장한 것이므로 덮어쓰지 않고 충돌을 알려준다.
 */
// 연달아 저장해도 스레드 알림은 한 번만: 마지막 저장 후 이 시간이 지나면 알린다.
const NOTICE_DELAY_MS = 60_000;

async function scheduleNotice(ctx: MutationCtx, threadId: string, version: number) {
  // 디스코드 채널/스레드 ID(숫자)로 만든 메모만 알림을 보낸다.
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
