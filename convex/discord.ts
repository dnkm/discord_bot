import { v } from "convex/values";
import { ed25519 } from "@noble/curves/ed25519.js";
import { hexToBytes } from "@noble/curves/utils.js";
import { internal } from "./_generated/api";
import {
  action,
  env,
  httpAction,
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { addGuildMember, isGuildAllowed } from "./access";
import { UNCATEGORIZED } from "./schema";

const DISCORD_API = "https://discord.com/api/v10";
const THREAD_TYPES = new Set([10, 11, 12]);
const SITE_URL = env.SITE_URL ?? "http://localhost:5173";

async function discordGet(path: string): Promise<Response> {
  return await fetch(`${DISCORD_API}${path}`, {
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
  });
}

/**
 * Checks with the bot token whether the signed-in user is in the given server.
 * The web app calls this when a page answers "needs_check".
 */
export const verifyMembership = action({
  args: { guildId: v.string() },
  returns: v.union(v.literal("member"), v.literal("not_member"), v.literal("not_configured")),
  handler: async (ctx, { guildId }): Promise<"member" | "not_member" | "not_configured"> => {
    const user = await ctx.runQuery(internal.users.currentUser, {});
    if (user === null) throw new Error("Please sign in.");
    if (!isGuildAllowed(guildId)) return "not_member";
    if (!env.DISCORD_BOT_TOKEN) return "not_configured";

    const res = await discordGet(`/guilds/${guildId}/members/${user.discordId}`);
    if (res.status === 404) return "not_member";
    if (!res.ok) throw new Error(`Discord membership check failed (${res.status})`);

    await ctx.runMutation(internal.users.addMember, { discordId: user.discordId, guildId });
    return "member";
  },
});

/** On /memo: remember the caller as a member and create or refresh the memo. */
export const handleMemoCommand = internalMutation({
  args: {
    discordId: v.string(),
    authorName: v.string(),
    guildId: v.string(),
    threadId: v.string(),
    channelId: v.string(),
    title: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await addGuildMember(ctx, args.discordId, args.guildId);

    const memo = await ctx.db
      .query("memos")
      .withIndex("by_threadId", (q) => q.eq("threadId", args.threadId))
      .unique();
    if (memo === null) {
      await ctx.db.insert("memos", {
        threadId: args.threadId,
        guildId: args.guildId,
        channelId: args.channelId,
        title: args.title,
        content: "",
        version: 1,
        updatedAt: Date.now(),
        updatedBy: args.authorName,
      });
    } else if (memo.channelId !== args.channelId || memo.guildId !== args.guildId) {
      await ctx.db.patch(memo._id, { guildId: args.guildId, channelId: args.channelId });
    }

    // Look up the category (and refresh names) in the background, so the reply stays fast.
    await ctx.scheduler.runAfter(0, internal.discord.resolveLocation, {
      threadId: args.threadId,
      guildId: args.guildId,
      channelId: args.channelId,
    });
    return null;
  },
});

/** Finds the channel's category and the server/category names, then files the memo. */
export const resolveLocation = internalAction({
  args: { threadId: v.string(), guildId: v.string(), channelId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { threadId, guildId } = args;
    let channelId = args.channelId;
    if (!env.DISCORD_BOT_TOKEN) {
      console.error("DISCORD_BOT_TOKEN is not set; memo filed as Uncategorized");
      await ctx.runMutation(internal.discord.fileMemo, {
        threadId,
        guildId,
        guildName: null,
        channelId,
        categoryId: UNCATEGORIZED,
        categoryName: "Uncategorized",
      });
      return null;
    }

    let channelRes = await discordGet(`/channels/${channelId}`);
    if (!channelRes.ok) throw new Error(`Channel lookup failed (${channelRes.status})`);
    let channel = (await channelRes.json()) as { type: number; parent_id?: string | null };
    // Given a thread (no parent in the interaction payload): step up to its text channel.
    if (THREAD_TYPES.has(channel.type) && channel.parent_id) {
      channelId = channel.parent_id;
      channelRes = await discordGet(`/channels/${channelId}`);
      if (!channelRes.ok) throw new Error(`Channel lookup failed (${channelRes.status})`);
      channel = (await channelRes.json()) as { type: number; parent_id?: string | null };
    }

    let categoryId = UNCATEGORIZED;
    let categoryName = "Uncategorized";
    if (channel.parent_id) {
      const catRes = await discordGet(`/channels/${channel.parent_id}`);
      if (!catRes.ok) throw new Error(`Category lookup failed (${catRes.status})`);
      const cat = (await catRes.json()) as { name: string };
      categoryId = channel.parent_id;
      categoryName = cat.name;
    }

    const guildRes = await discordGet(`/guilds/${guildId}`);
    const guildName = guildRes.ok ? ((await guildRes.json()) as { name: string }).name : null;

    await ctx.runMutation(internal.discord.fileMemo, {
      threadId,
      guildId,
      guildName,
      channelId,
      categoryId,
      categoryName,
    });
    return null;
  },
});

export const fileMemo = internalMutation({
  args: {
    threadId: v.string(),
    guildId: v.string(),
    guildName: v.union(v.string(), v.null()),
    channelId: v.string(),
    categoryId: v.string(),
    categoryName: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, { threadId, guildId, guildName, channelId, categoryId, categoryName }) => {
    const memo = await ctx.db
      .query("memos")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .unique();
    if (memo !== null && (memo.categoryId !== categoryId || memo.channelId !== channelId)) {
      await ctx.db.patch(memo._id, { categoryId, channelId });
    }

    const cat = await ctx.db
      .query("categories")
      .withIndex("by_guild_category", (q) => q.eq("guildId", guildId).eq("categoryId", categoryId))
      .unique();
    if (cat === null) await ctx.db.insert("categories", { guildId, categoryId, name: categoryName });
    else if (cat.name !== categoryName) await ctx.db.patch(cat._id, { name: categoryName });

    if (guildName !== null) {
      const g = await ctx.db
        .query("guilds")
        .withIndex("by_guildId", (q) => q.eq("guildId", guildId))
        .unique();
      if (g === null) await ctx.db.insert("guilds", { guildId, name: guildName });
      else if (g.name !== guildName) await ctx.db.patch(g._id, { name: guildName });
    }
    return null;
  },
});

export const memoForNotice = internalQuery({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) =>
    ctx.db
      .query("memos")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .unique(),
});

/** Shortly after a save, post a notice in the thread unless a later save happened. */
export const notifyThread = internalAction({
  args: { threadId: v.string(), version: v.number() },
  returns: v.null(),
  handler: async (ctx, { threadId, version }) => {
    if (!env.DISCORD_BOT_TOKEN) return null;
    const memo = await ctx.runQuery(internal.discord.memoForNotice, { threadId });
    // A later save sends its own notice instead.
    if (memo === null || memo.version !== version) return null;

    const res = await fetch(`${DISCORD_API}/channels/${threadId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        content: `📝 ${memo.updatedBy} updated the memo: <${SITE_URL}/m/${threadId}>`,
        allowed_mentions: { parse: [] },
      }),
    });
    if (!res.ok) console.error("Thread notice failed", res.status, await res.text());
    return null;
  },
});

// Discord interaction types
const PING = 1;
const APPLICATION_COMMAND = 2;
const PONG = 1;
const CHANNEL_MESSAGE = 4;
const EPHEMERAL = 1 << 6;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function reply(content: string, ephemeral = false) {
  return json({
    type: CHANNEL_MESSAGE,
    data: { content, flags: ephemeral ? EPHEMERAL : 0, allowed_mentions: { parse: [] } },
  });
}

function verifySignature(body: string, signature: string, timestamp: string, publicKey: string) {
  try {
    return ed25519.verify(
      hexToBytes(signature),
      new TextEncoder().encode(timestamp + body),
      hexToBytes(publicKey),
    );
  } catch {
    return false;
  }
}

/**
 * Discord Interactions Endpoint URL:
 * https://<deployment>.convex.site/discord/interactions
 * Convex receives slash commands directly, so no bot server is needed.
 */
export const interactions = httpAction(async (ctx, request) => {
  const publicKey = env.DISCORD_PUBLIC_KEY;
  if (!publicKey) return new Response("DISCORD_PUBLIC_KEY not set", { status: 500 });

  const signature = request.headers.get("X-Signature-Ed25519") ?? "";
  const timestamp = request.headers.get("X-Signature-Timestamp") ?? "";
  const body = await request.text();
  if (!verifySignature(body, signature, timestamp, publicKey)) {
    return new Response("invalid request signature", { status: 401 });
  }

  const interaction = JSON.parse(body);
  if (interaction.type === PING) return json({ type: PONG });
  if (interaction.type !== APPLICATION_COMMAND || interaction.data?.name !== "memo") {
    return reply("Unknown command.", true);
  }

  const guildId: string | undefined = interaction.guild_id;
  const user = interaction.member?.user;
  if (!guildId || !user?.id) return reply("Use this inside a server channel.", true);
  if (!isGuildAllowed(guildId)) return reply("This command isn't available in this server.", true);

  const channel = interaction.channel ?? {};
  const threadId: string = interaction.channel_id;
  const isThread = THREAD_TYPES.has(channel.type);
  // For a thread, the text channel (and so the category) is its parent.
  // If Discord leaves out parent_id, resolveLocation finds it from the thread.
  const channelId: string = (isThread && channel.parent_id) || threadId;
  const title: string = channel.name ?? "New memo";

  await ctx.runMutation(internal.discord.handleMemoCommand, {
    discordId: user.id,
    authorName: user.global_name ?? user.username ?? "Discord",
    guildId,
    threadId,
    channelId,
    title,
  });

  const url = `${SITE_URL}/m/${threadId}`;
  const note = isThread ? "" : "\n(Use it inside a thread to get a separate memo per thread.)";
  return reply(`📝 Memo for **${title}**\n${url}${note}`);
});
