import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { currentUser, isGuildMember, requireGuildMember, requireSuperAdmin } from "./access";

/**
 * What a page gets back when the caller may not be allowed in yet. "needs_check" means the
 * browser should ask the bot to confirm server membership (discord.verifyMembership), after
 * which this query re-runs by itself.
 */
type Gate =
  | { status: "signed_out" }
  | { status: "not_found" }
  | { status: "needs_check"; guildId: string };

async function gate(ctx: QueryCtx, guildId: string): Promise<Gate | null> {
  const user = await currentUser(ctx);
  if (user === null) return { status: "signed_out" };
  if (!(await isGuildMember(ctx, user, guildId))) return { status: "needs_check", guildId };
  return null;
}

async function categoryName(ctx: QueryCtx, guildId: string, categoryId: string | undefined) {
  if (categoryId === undefined) return null;
  const row = await ctx.db
    .query("categories")
    .withIndex("by_guild_category", (q) => q.eq("guildId", guildId).eq("categoryId", categoryId))
    .unique();
  return row?.name ?? null;
}

async function findMemo(ctx: QueryCtx | MutationCtx, threadId: string) {
  return await ctx.db
    .query("memos")
    .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
    .unique();
}

export const get = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    const memo = await findMemo(ctx, threadId);
    if (memo === null) return { status: "not_found" } as const;
    const blocked = await gate(ctx, memo.guildId);
    if (blocked) return blocked;
    return {
      status: "ok" as const,
      memo,
      categoryName: await categoryName(ctx, memo.guildId, memo.categoryId),
    };
  },
});

/** The list members see: every memo in one Discord category of one server. */
export const listByCategory = query({
  args: { guildId: v.string(), categoryId: v.string() },
  handler: async (ctx, { guildId, categoryId }) => {
    const blocked = await gate(ctx, guildId);
    if (blocked) return blocked;
    const memos = await ctx.db
      .query("memos")
      .withIndex("by_category", (q) => q.eq("guildId", guildId).eq("categoryId", categoryId))
      .collect();
    const guild = await ctx.db
      .query("guilds")
      .withIndex("by_guildId", (q) => q.eq("guildId", guildId))
      .unique();
    return {
      status: "ok" as const,
      guildName: guild?.name ?? null,
      categoryName: await categoryName(ctx, guildId, categoryId),
      memos: memos
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map(({ threadId, title, updatedAt, updatedBy }) => ({
          threadId,
          title,
          updatedAt,
          updatedBy,
        })),
    };
  },
});

// Saves by the same person within this window count as one history entry.
const MERGE_WINDOW_MS = 30 * 60_000;

// One thread notice per burst of saves: sent this long after the last save.
const NOTICE_DELAY_MS = 60_000;

/**
 * Turn-based editing: if the version I started editing from (baseVersion)
 * differs from the stored one, someone saved first, so report a conflict instead of overwriting.
 */
export const save = mutation({
  args: {
    threadId: v.string(),
    title: v.string(),
    content: v.string(),
    baseVersion: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await findMemo(ctx, args.threadId);
    if (existing === null) throw new Error("This memo no longer exists.");
    const author = (await requireGuildMember(ctx, existing.guildId)).name;

    if (existing.version !== args.baseVersion) {
      return { ok: false as const, currentVersion: existing.version };
    }

    // Keep the previous content in history, unless the same person saved it
    // less than MERGE_WINDOW_MS ago: then their saves fold into one history entry.
    const sameBurst =
      existing.updatedBy === author && Date.now() - existing.updatedAt < MERGE_WINDOW_MS;
    if (!sameBurst) await ctx.db.insert("revisions", {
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
      updatedAt: Date.now(),
      updatedBy: author,
    });
    // Saving ends the edit session: free the lock for others.
    const lock = await ctx.db
      .query("editLocks")
      .withIndex("by_threadId", (q) => q.eq("threadId", args.threadId))
      .unique();
    if (lock !== null) await ctx.db.delete(lock._id);

    await ctx.scheduler.runAfter(NOTICE_DELAY_MS, internal.discord.notifyThread, {
      threadId: args.threadId,
      version,
    });
    return { ok: true as const, version };
  },
});

export const revisions = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    const memo = await findMemo(ctx, threadId);
    if (memo === null) return [];
    await requireGuildMember(ctx, memo.guildId);
    return await ctx.db
      .query("revisions")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .order("desc")
      .take(30);
  },
});

/** Super admin: delete a memo and all its history. */
export const remove = mutation({
  args: { threadId: v.string() },
  returns: v.null(),
  handler: async (ctx, { threadId }) => {
    await requireSuperAdmin(ctx);
    const memo = await findMemo(ctx, threadId);
    if (memo !== null) await ctx.db.delete(memo._id);
    const revs = await ctx.db
      .query("revisions")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .collect();
    for (const r of revs) await ctx.db.delete(r._id);
    return null;
  },
});
