import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // 디스코드로 로그인한 사람
  users: defineTable({
    discordId: v.string(),
    name: v.string(),
    avatarUrl: v.string(),
    // 회사 디스코드 서버 멤버로 확인됐는지
    isMember: v.boolean(),
  }).index("by_discordId", ["discordId"]),

  // /memo 명령을 쓴 적이 있어 서버 멤버로 확인된 디스코드 계정
  knownMembers: defineTable({
    discordId: v.string(),
  }).index("by_discordId", ["discordId"]),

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
