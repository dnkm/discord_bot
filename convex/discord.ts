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

const DISCORD_API = "https://discord.com/api/v10";
const SITE_URL = env.SITE_URL ?? "http://localhost:5173";

/**
 * Checks with the bot token whether the signed-in user is in the company server.
 * The web app calls this once right after sign-in.
 */
export const verifyMembership = action({
  args: {},
  returns: v.union(v.literal("member"), v.literal("not_member"), v.literal("not_configured")),
  handler: async (ctx): Promise<"member" | "not_member" | "not_configured"> => {
    const user = await ctx.runQuery(internal.users.currentUser, {});
    if (user === null) throw new Error("Please sign in.");
    if (user.isMember) return "member";

    if (!env.DISCORD_BOT_TOKEN || !env.DISCORD_GUILD_ID) return "not_configured";

    const res = await fetch(
      `${DISCORD_API}/guilds/${env.DISCORD_GUILD_ID}/members/${user.discordId}`,
      { headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` } },
    );
    if (res.status === 404) return "not_member";
    if (!res.ok) throw new Error(`Discord membership check failed (${res.status})`);

    await ctx.runMutation(internal.users.setMember, { userId: user._id, isMember: true });
    return "member";
  },
});

/** On /memo: remember the caller as a member and create the thread's memo if missing. */
export const handleMemoCommand = internalMutation({
  args: { discordId: v.string(), threadId: v.string(), threadName: v.string() },
  returns: v.null(),
  handler: async (ctx, { discordId, threadId, threadName }) => {
    const known = await ctx.db
      .query("knownMembers")
      .withIndex("by_discordId", (q) => q.eq("discordId", discordId))
      .unique();
    if (known === null) await ctx.db.insert("knownMembers", { discordId });

    const user = await ctx.db
      .query("users")
      .withIndex("by_discordId", (q) => q.eq("discordId", discordId))
      .unique();
    if (user !== null && !user.isMember) await ctx.db.patch("users", user._id, { isMember: true });

    const memo = await ctx.db
      .query("memos")
      .withIndex("by_threadId", (q) => q.eq("threadId", threadId))
      .unique();
    if (memo === null) {
      await ctx.db.insert("memos", {
        threadId,
        title: threadName,
        content: "",
        version: 1,
        updatedAt: Date.now(),
        updatedBy: "Discord",
      });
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
const THREAD_TYPES = new Set([10, 11, 12]);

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

  if (env.DISCORD_GUILD_ID && interaction.guild_id !== env.DISCORD_GUILD_ID) {
    return reply("This command isn't available in this server.", true);
  }
  const discordId: string | undefined = interaction.member?.user?.id;
  if (!discordId) return reply("Use this inside a server channel.", true);

  const channel = interaction.channel ?? {};
  const threadId: string = interaction.channel_id;
  const isThread = THREAD_TYPES.has(channel.type);
  const threadName: string = channel.name ?? "New memo";

  await ctx.runMutation(internal.discord.handleMemoCommand, { discordId, threadId, threadName });

  const url = `${SITE_URL}/m/${threadId}`;
  const note = isThread ? "" : "\n(Use it inside a thread to get a separate memo per thread.)";
  return reply(`📝 Memo for **${threadName}**\n${url}${note}`);
});
