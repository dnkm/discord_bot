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
import { renderForDiscord as render } from "./lib/discordText";

const DISCORD_API = "https://discord.com/api/v10";
const THREAD_TYPES = new Set([10, 11, 12]);
const SITE_URL = env.SITE_URL ?? "http://localhost:5173";
// Links posted in Discord go to /o/<id>, a launcher that reuses one browser tab for memos.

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

/**
 * Finds the channel's category and the server/category names, then files the memo.
 * Uses the server's channel list, which the bot can read even for channels it can't view.
 */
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

    const guildRes = await discordGet(`/guilds/${guildId}`);
    if (!guildRes.ok) {
      throw new Error(
        `Server lookup failed (${guildRes.status}). Is the bot a member of server ${guildId}?`,
      );
    }
    const guildName = ((await guildRes.json()) as { name: string }).name;

    const listRes = await discordGet(`/guilds/${guildId}/channels`);
    if (!listRes.ok) throw new Error(`Channel list lookup failed (${listRes.status})`);
    type Channel = { id: string; name: string; type: number; parent_id?: string | null };
    const channels = (await listRes.json()) as Channel[];
    const byId = new Map(channels.map((c) => [c.id, c]));

    // The list has no threads. If we were handed a thread, ask for its parent channel.
    if (!byId.has(channelId)) {
      const res = await discordGet(`/channels/${channelId}`);
      if (!res.ok) {
        throw new Error(
          `Thread lookup failed (${res.status}). The bot may not be able to view channel ${channelId}.`,
        );
      }
      const thread = (await res.json()) as Channel;
      if (thread.parent_id) channelId = thread.parent_id;
    }

    const parentId = byId.get(channelId)?.parent_id ?? null;
    const category = parentId ? byId.get(parentId) : undefined;

    await ctx.runMutation(internal.discord.fileMemo, {
      threadId,
      guildId,
      guildName,
      channelId,
      categoryId: category ? category.id : UNCATEGORIZED,
      categoryName: category ? category.name : "Uncategorized",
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
        content: `📝 ${memo.updatedBy} updated the memo: <${SITE_URL}/o/${threadId}>`,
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
const MESSAGE_COMPONENT = 3;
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

const PERMISSIONS: [bigint, string][] = [
  [1n << 10n, "View Channels"],
  [1n << 11n, "Send Messages"],
  [1n << 38n, "Send Messages in Threads"],
];
const ADMINISTRATOR = 1n << 3n;

/** Names of the permissions the bot lacks for /memo here, from the interaction's app_permissions. */
function missingBotPermissions(appPermissions: string | undefined, isThread: boolean): string[] {
  if (appPermissions === undefined) return [];
  const have = BigInt(appPermissions);
  if (have & ADMINISTRATOR) return [];
  return PERMISSIONS.filter(([bit, name]) => {
    if (name === "Send Messages" && isThread) return false;
    if (name === "Send Messages in Threads" && !isThread) return false;
    return (have & bit) === 0n;
  }).map(([, name]) => name);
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

  const guildId: string | undefined = interaction.guild_id;
  const user = interaction.member?.user;
  if (!guildId || !user?.id) return reply("Use this inside a server channel.", true);
  if (!isGuildAllowed(guildId)) return reply("This command isn't available in this server.", true);
  const userName: string = user.global_name ?? user.username ?? "Someone";

  // "Share to channel" button under a /memo-view preview
  if (interaction.type === MESSAGE_COMPONENT) {
    const customId: string = interaction.data?.custom_id ?? "";
    if (!customId.startsWith("share:")) return reply("Unknown button.", true);
    const threadId = customId.slice("share:".length);
    const memo = await ctx.runQuery(internal.discord.memoForNotice, { threadId });
    if (memo === null || memo.guildId !== guildId) return reply("That memo no longer exists.", true);
    return reply(render(memo.title, memo.content, `${SITE_URL}/o/${threadId}`, `shared by ${userName}`));
  }

  if (interaction.type !== APPLICATION_COMMAND) return reply("Unknown command.", true);
  const command: string = interaction.data?.name;
  const threadId: string = interaction.channel_id;

  if (command === "memo-view") {
    const memo = await ctx.runQuery(internal.discord.memoForNotice, { threadId });
    if (memo === null) {
      return reply("There's no memo here yet. Use /memo to create one.", true);
    }
    await ctx.runMutation(internal.users.addMember, { discordId: user.id, guildId });
    return json({
      type: CHANNEL_MESSAGE,
      data: {
        content: render(memo.title, memo.content, `${SITE_URL}/o/${threadId}`),
        flags: EPHEMERAL,
        allowed_mentions: { parse: [] },
        components: [
          {
            type: 1,
            components: [
              { type: 2, style: 2, label: "Share to channel", custom_id: `share:${threadId}` },
            ],
          },
        ],
      },
    });
  }

  if (command !== "memo") return reply("Unknown command.", true);

  const channel = interaction.channel ?? {};
  const isThread = THREAD_TYPES.has(channel.type);

  // Discord tells us what the bot may do here. Without these the memo can't be
  // filed or announced properly, so say what's missing instead of handing out a link.
  const missing = missingBotPermissions(interaction.app_permissions, isThread);
  if (missing.length > 0) {
    return reply(
      `⚠️ The memo bot can't work in this ${isThread ? "thread" : "channel"} yet. ` +
        `It's missing: **${missing.join(", ")}**.\n` +
        `Fix: Edit Category (or Edit Channel) → Permissions → add the bot's role and allow ${missing.join(", ")}. ` +
        `Then run /memo again.`,
      true,
    );
  }
  // For a thread, the text channel (and so the category) is its parent.
  // If Discord leaves out parent_id, resolveLocation finds it from the thread.
  const channelId: string = (isThread && channel.parent_id) || threadId;
  const title: string = channel.name ?? "New memo";

  await ctx.runMutation(internal.discord.handleMemoCommand, {
    discordId: user.id,
    authorName: userName,
    guildId,
    threadId,
    channelId,
    title,
  });

  const url = `${SITE_URL}/o/${threadId}`;
  const note = isThread ? "" : "\n(Use it inside a thread to get a separate memo per thread.)";
  return reply(`📝 Memo for **${title}**\n${url}${note}`);
});
