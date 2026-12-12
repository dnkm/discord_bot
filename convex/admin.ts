import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireSuperAdmin } from "./access";
import { UNCATEGORIZED } from "./schema";

/** Super admin: every server that has memos. */
export const guilds = query({
  args: {},
  handler: async (ctx) => {
    await requireSuperAdmin(ctx);
    const memos = await ctx.db.query("memos").collect();
    const counts = new Map<string, number>();
    for (const m of memos) counts.set(m.guildId, (counts.get(m.guildId) ?? 0) + 1);
    const result = [];
    for (const [guildId, count] of counts) {
      const g = await ctx.db
        .query("guilds")
        .withIndex("by_guildId", (q) => q.eq("guildId", guildId))
        .unique();
      result.push({ guildId, name: g?.name ?? guildId, count });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Super admin: every category in a server that has memos, Uncategorized included. */
export const categories = query({
  args: { guildId: v.string() },
  handler: async (ctx, { guildId }) => {
    await requireSuperAdmin(ctx);
    const memos = await ctx.db
      .query("memos")
      .withIndex("by_guild", (q) => q.eq("guildId", guildId))
      .collect();
    const counts = new Map<string, number>();
    for (const m of memos) {
      if (m.categoryId === undefined) continue;
      counts.set(m.categoryId, (counts.get(m.categoryId) ?? 0) + 1);
    }
    const guild = await ctx.db
      .query("guilds")
      .withIndex("by_guildId", (q) => q.eq("guildId", guildId))
      .unique();
    const cats = [];
    for (const [categoryId, count] of counts) {
      const c = await ctx.db
        .query("categories")
        .withIndex("by_guild_category", (q) =>
          q.eq("guildId", guildId).eq("categoryId", categoryId),
        )
        .unique();
      cats.push({
        categoryId,
        name: categoryId === UNCATEGORIZED ? "Uncategorized" : (c?.name ?? categoryId),
        count,
      });
    }
    cats.sort((a, b) =>
      a.categoryId === UNCATEGORIZED ? 1 : b.categoryId === UNCATEGORIZED ? -1 : a.name.localeCompare(b.name),
    );
    return { guildName: guild?.name ?? guildId, categories: cats };
  },
});
