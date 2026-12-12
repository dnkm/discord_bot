import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** Category ID used for channels that sit outside any Discord category. */
export const UNCATEGORIZED = "none";

export default defineSchema({
  // People who signed in with Discord
  users: defineTable({
    discordId: v.string(),
    name: v.string(),
    avatarUrl: v.string(),
    // Legacy single-server flag; membership now lives in guildMembers.
    isMember: v.optional(v.boolean()),
  }).index("by_discordId", ["discordId"]),

  // Discord accounts confirmed as members of a server (by /memo or a bot lookup)
  guildMembers: defineTable({
    discordId: v.string(),
    guildId: v.string(),
  }).index("by_discordId_guildId", ["discordId", "guildId"]),

  // Legacy table from the single-server version. Safe to clear in the dashboard.
  knownMembers: defineTable({
    discordId: v.string(),
  }).index("by_discordId", ["discordId"]),

  // Discord servers that have memos (names cached for display)
  guilds: defineTable({
    guildId: v.string(),
    name: v.string(),
  }).index("by_guildId", ["guildId"]),

  // Discord categories (names cached for display). categoryId is UNCATEGORIZED for none.
  categories: defineTable({
    guildId: v.string(),
    categoryId: v.string(),
    name: v.string(),
  }).index("by_guild_category", ["guildId", "categoryId"]),

  // One memo per Discord thread or channel
  memos: defineTable({
    threadId: v.string(),
    guildId: v.string(),
    // The text channel: the thread's parent, or the channel itself
    channelId: v.string(),
    // Filled in right after /memo by a bot lookup; missing for a moment
    categoryId: v.optional(v.string()),
    title: v.string(),
    content: v.string(),
    version: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  })
    .index("by_threadId", ["threadId"])
    .index("by_category", ["guildId", "categoryId"])
    .index("by_guild", ["guildId"]),

  // Who is editing a memo right now. Kept alive by a heartbeat while the editor is open.
  editLocks: defineTable({
    threadId: v.string(),
    userId: v.id("users"),
    name: v.string(),
    expiresAt: v.number(),
  }).index("by_threadId", ["threadId"]),

  // Previous content saved on every save, for restoring
  revisions: defineTable({
    threadId: v.string(),
    version: v.number(),
    title: v.string(),
    content: v.string(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index("by_threadId", ["threadId", "version"]),
});
