import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireSuperAdmin } from "./access";
import { UNCATEGORIZED } from "./schema";

/**
 * Super admin: every server with memos, each with its categories and memo counts.
 * Counts are computed from the memos table on every read, so they are always current.
 * Memos whose category lookup hasn't finished (or failed) are listed under "pending".
 */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    await requireSuperAdmin(ctx);
    const memos = (await ctx.db.query("memos").collect()).filter((m) => m.deletedAt === undefined);

    type Cat = { categoryId: string; name: string; icon: string | null; count: number };
    type Pending = { threadId: string; title: string; updatedAt: number; updatedBy: string };
    const guilds = new Map<string, { cats: Map<string, Cat>; pending: Pending[]; total: number }>();

    for (const m of memos) {
      let g = guilds.get(m.guildId);
      if (!g) guilds.set(m.guildId, (g = { cats: new Map(), pending: [], total: 0 }));
      g.total++;
      if (m.categoryId === undefined) {
        const { threadId, title, updatedAt, updatedBy } = m;
        g.pending.push({ threadId, title, updatedAt, updatedBy });
        continue;
      }
      const c = g.cats.get(m.categoryId);
      if (c) c.count++;
      else g.cats.set(m.categoryId, { categoryId: m.categoryId, name: "", icon: null, count: 1 });
    }

    const result = [];
    for (const [guildId, g] of guilds) {
      const guild = await ctx.db
        .query("guilds")
        .withIndex("by_guildId", (q) => q.eq("guildId", guildId))
        .unique();
      for (const c of g.cats.values()) {
        const row = await ctx.db
          .query("categories")
          .withIndex("by_guild_category", (q) =>
            q.eq("guildId", guildId).eq("categoryId", c.categoryId),
          )
          .unique();
        c.name = c.categoryId === UNCATEGORIZED ? "Uncategorized" : (row?.name ?? c.categoryId);
        c.icon = row?.icon ?? null;
      }
      const categories = [...g.cats.values()].sort((a, b) =>
        a.categoryId === UNCATEGORIZED
          ? 1
          : b.categoryId === UNCATEGORIZED
            ? -1
            : a.name.localeCompare(b.name),
      );
      result.push({
        guildId,
        name: guild?.name ?? guildId,
        total: g.total,
        categories,
        pending: g.pending,
      });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/**
 * Super admin: look up every memo's server name, channel and category again
 * (fixes memos stuck without a category, renamed categories and moved channels).
 */
export const rescan = mutation({
  args: { guildId: v.optional(v.string()) },
  returns: v.number(),
  handler: async (ctx, { guildId }) => {
    await requireSuperAdmin(ctx);
    const memos = guildId
      ? await ctx.db
          .query("memos")
          .withIndex("by_guild", (q) => q.eq("guildId", guildId))
          .collect()
      : await ctx.db.query("memos").collect();
    for (const [i, m] of memos.entries()) {
      // Spread the Discord API calls out a little to stay clear of rate limits.
      await ctx.scheduler.runAfter(i * 300, internal.discord.resolveLocation, {
        threadId: m.threadId,
        guildId: m.guildId,
        channelId: m.channelId,
      });
    }
    return memos.length;
  },
});

/** Super admin: set (or clear, with an empty string) the emoji shown for a category. */
export const setCategoryIcon = mutation({
  args: { guildId: v.string(), categoryId: v.string(), icon: v.string() },
  returns: v.null(),
  handler: async (ctx, { guildId, categoryId, icon }) => {
    await requireSuperAdmin(ctx);
    const row = await ctx.db
      .query("categories")
      .withIndex("by_guild_category", (q) => q.eq("guildId", guildId).eq("categoryId", categoryId))
      .unique();
    const value = icon.trim() || undefined;
    if (row !== null) await ctx.db.patch(row._id, { icon: value });
    else
      await ctx.db.insert("categories", {
        guildId,
        categoryId,
        name: categoryId === UNCATEGORIZED ? "Uncategorized" : categoryId,
        icon: value,
      });
    return null;
  },
});
