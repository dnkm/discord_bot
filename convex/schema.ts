import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // 디스코드 스레드 하나당 메모 하나
  memos: defineTable({
    threadId: v.string(),
    title: v.string(),
    content: v.string(),
    version: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index("by_threadId", ["threadId"]),

  // 저장할 때마다 이전 내용을 남겨서 되돌릴 수 있게
  revisions: defineTable({
    threadId: v.string(),
    version: v.number(),
    title: v.string(),
    content: v.string(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index("by_threadId", ["threadId", "version"]),
});
