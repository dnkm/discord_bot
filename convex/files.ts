import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireGuildMember } from "./access";

async function memoGuild(ctx: Parameters<typeof requireGuildMember>[0], threadId: string) {
  const memo = await ctx.db
    .query("memos")
    .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
    .unique();
  if (memo === null) throw new Error("This memo no longer exists.");
  return memo.guildId;
}

/** Step 1 of an image upload from the editor: a one-time URL to POST the file to. */
export const generateUploadUrl = mutation({
  args: { threadId: v.string() },
  returns: v.string(),
  handler: async (ctx, { threadId }) => {
    await requireGuildMember(ctx, await memoGuild(ctx, threadId));
    return await ctx.storage.generateUploadUrl();
  },
});

/** Step 2: the public URL of the uploaded file, to put in the markdown. */
export const imageUrl = mutation({
  args: { threadId: v.string(), storageId: v.id("_storage") },
  returns: v.string(),
  handler: async (ctx, { threadId, storageId }) => {
    await requireGuildMember(ctx, await memoGuild(ctx, threadId));
    const url = await ctx.storage.getUrl(storageId);
    if (url === null) throw new Error("Upload not found.");
    return url;
  },
});
