import { v } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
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

async function categoryInfo(ctx: QueryCtx, guildId: string, categoryId: string | undefined) {
  if (categoryId === undefined) return { name: null, icon: null };
  const row = await ctx.db
    .query("categories")
    .withIndex("by_guild_category", (q) => q.eq("guildId", guildId).eq("categoryId", categoryId))
    .unique();
  return { name: row?.name ?? null, icon: row?.icon ?? null };
}

/** The memo for a thread, including one in the trash. */
async function findAnyMemo(ctx: QueryCtx | MutationCtx, threadId: string) {
  return await ctx.db
    .query("memos")
    .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
    .unique();
}

/** The memo for a thread, unless it is in the trash. */
export async function findMemo(ctx: QueryCtx | MutationCtx, threadId: string) {
  const memo = await findAnyMemo(ctx, threadId);
  return memo === null || memo.deletedAt !== undefined ? null : memo;
}

export const get = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    const memo = await findMemo(ctx, threadId);
    if (memo === null) return { status: "not_found" } as const;
    const blocked = await gate(ctx, memo.guildId);
    if (blocked) return blocked;
    const category = await categoryInfo(ctx, memo.guildId, memo.categoryId);
    return {
      status: "ok" as const,
      memo,
      categoryName: category.name,
      categoryIcon: category.icon,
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
      .collect()
      .then((all) => all.filter((m) => m.deletedAt === undefined));
    const guild = await ctx.db
      .query("guilds")
      .withIndex("by_guildId", (q) => q.eq("guildId", guildId))
      .unique();
    const category = await categoryInfo(ctx, guildId, categoryId);
    return {
      status: "ok" as const,
      guildName: guild?.name ?? null,
      categoryName: category.name,
      categoryIcon: category.icon,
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
    const user = await requireGuildMember(ctx, existing.guildId);
    const author = user.name;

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
      updatedById: existing.updatedById,
    });

    const version = existing.version + 1;
    await ctx.db.patch(existing._id, {
      title: args.title,
      content: args.content,
      version,
      updatedAt: Date.now(),
      updatedBy: author,
      updatedById: user._id,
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

/**
 * Everyone who has written this memo, most recent first, with their Discord avatars.
 * Older saves only stored a name, so those are matched to users by name.
 */
export const contributors = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    const memo = await findMemo(ctx, threadId);
    if (memo === null) return [];
    await requireGuildMember(ctx, memo.guildId);
    const revs = await ctx.db
      .query("revisions")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .order("desc")
      .collect();
    const entries = [memo, ...revs].filter((e) => e.version > 1 || e.content !== "");
    const users = await ctx.db.query("users").collect();
    const seen = new Set<string>();
    const result: { name: string; avatarUrl: string | null; edits: number }[] = [];
    for (const e of entries) {
      const user =
        (e.updatedById && users.find((u) => u._id === e.updatedById)) ||
        users.find((u) => u.name === e.updatedBy);
      const key = user?._id ?? e.updatedBy;
      if (seen.has(key)) {
        result.find((r) => r.name === (user?.name ?? e.updatedBy))!.edits++;
        continue;
      }
      seen.add(key);
      result.push({ name: user?.name ?? e.updatedBy, avatarUrl: user?.avatarUrl ?? null, edits: 1 });
    }
    return result;
  },
});

/** Super admin: move a memo to the trash. It can be restored until it is purged. */
export const remove = mutation({
  args: { threadId: v.string() },
  returns: v.null(),
  handler: async (ctx, { threadId }) => {
    await requireSuperAdmin(ctx);
    const memo = await findMemo(ctx, threadId);
    if (memo !== null) await ctx.db.patch(memo._id, { deletedAt: Date.now() });
    return null;
  },
});

/** Super admin: everything in the trash, newest first. */
export const trash = query({
  args: {},
  handler: async (ctx) => {
    await requireSuperAdmin(ctx);
    const memos = await ctx.db
      .query("memos")
      .withIndex("by_deletedAt", (q) => q.gt("deletedAt", 0))
      .order("desc")
      .collect();
    const guilds = await ctx.db.query("guilds").collect();
    return memos.map((m) => ({
      threadId: m.threadId,
      title: m.title,
      deletedAt: m.deletedAt!,
      updatedBy: m.updatedBy,
      guildName: guilds.find((g) => g.guildId === m.guildId)?.name ?? m.guildId,
    }));
  },
});

/** Super admin: take a memo out of the trash. */
export const restore = mutation({
  args: { threadId: v.string() },
  returns: v.null(),
  handler: async (ctx, { threadId }) => {
    await requireSuperAdmin(ctx);
    const memo = await findAnyMemo(ctx, threadId);
    if (memo !== null) await ctx.db.patch(memo._id, { deletedAt: undefined });
    return null;
  },
});

async function purgeMemo(ctx: MutationCtx, threadId: string) {
  const memo = await findAnyMemo(ctx, threadId);
  if (memo === null || memo.deletedAt === undefined) return;
  await ctx.db.delete(memo._id);
  const revs = await ctx.db
    .query("revisions")
    .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
    .collect();
  for (const r of revs) await ctx.db.delete(r._id);
}

/** Super admin: delete trashed memos for good (one, or the whole trash). */
export const purge = mutation({
  args: { threadId: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { threadId }) => {
    await requireSuperAdmin(ctx);
    if (threadId !== undefined) {
      await purgeMemo(ctx, threadId);
      return null;
    }
    const all = await ctx.db
      .query("memos")
      .withIndex("by_deletedAt", (q) => q.gt("deletedAt", 0))
      .collect();
    for (const m of all) await purgeMemo(ctx, m.threadId);
    return null;
  },
});

/** Trashed memos are deleted for good after this long (daily cron). */
export const TRASH_DAYS = 30;

export const purgeOldTrash = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - TRASH_DAYS * 24 * 60 * 60_000;
    const old = await ctx.db
      .query("memos")
      .withIndex("by_deletedAt", (q) => q.gt("deletedAt", 0).lt("deletedAt", cutoff))
      .collect();
    for (const m of old) await purgeMemo(ctx, m.threadId);
    return null;
  },
});
