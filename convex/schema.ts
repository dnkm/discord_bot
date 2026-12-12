import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // People who signed in with Discord
  users: defineTable({
    discordId: v.string(),
    name: v.string(),
    avatarUrl: v.string(),
    // Confirmed member of the company Discord server
    isMember: v.boolean(),
  }).index("by_discordId", ["discordId"]),

  // Discord accounts confirmed as members because they used /memo
  knownMembers: defineTable({
    discordId: v.string(),
  }).index("by_discordId", ["discordId"]),

  // One memo per Discord thread
  memos: defineTable({
    threadId: v.string(),
    title: v.string(),
    content: v.string(),
    version: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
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
