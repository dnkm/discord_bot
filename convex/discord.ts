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
 * 로그인한 사람이 회사 디스코드 서버 멤버인지 봇 토큰으로 확인한다.
 * 로그인 직후 웹 화면이 한 번 부른다.
 */
export const verifyMembership = action({
  args: {},
  returns: v.union(v.literal("member"), v.literal("not_member"), v.literal("not_configured")),
  handler: async (ctx): Promise<"member" | "not_member" | "not_configured"> => {
    const user = await ctx.runQuery(internal.users.currentUser, {});
    if (user === null) throw new Error("로그인이 필요해요.");
    if (user.isMember) return "member";

    if (!env.DISCORD_BOT_TOKEN || !env.DISCORD_GUILD_ID) return "not_configured";

    const res = await fetch(
      `${DISCORD_API}/guilds/${env.DISCORD_GUILD_ID}/members/${user.discordId}`,
      { headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` } },
    );
    if (res.status === 404) return "not_member";
    if (!res.ok) throw new Error(`디스코드 확인 실패 (${res.status})`);

    await ctx.runMutation(internal.users.setMember, { userId: user._id, isMember: true });
    return "member";
  },
});

/** /memo 명령을 처리할 때: 쓴 사람을 멤버로 기억하고, 스레드 메모가 없으면 만든다. */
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
        updatedBy: "디스코드",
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

/** 메모가 저장되고 잠시 뒤, 그 사이 더 저장이 없었으면 스레드에 알림을 남긴다. */
export const notifyThread = internalAction({
  args: { threadId: v.string(), version: v.number() },
  returns: v.null(),
  handler: async (ctx, { threadId, version }) => {
    if (!env.DISCORD_BOT_TOKEN) return null;
    const memo = await ctx.runQuery(internal.discord.memoForNotice, { threadId });
    // 그 뒤에 또 저장됐으면 그 저장의 알림이 대신 나간다.
    if (memo === null || memo.version !== version) return null;

    const res = await fetch(`${DISCORD_API}/channels/${threadId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        content: `📝 ${memo.updatedBy}님이 메모를 업데이트했어요: <${SITE_URL}/m/${threadId}>`,
        allowed_mentions: { parse: [] },
      }),
    });
    if (!res.ok) console.error("스레드 알림 실패", res.status, await res.text());
    return null;
  },
});

// 디스코드 interaction 타입들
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
 * 디스코드 Interactions Endpoint URL:
 * https://<deployment>.convex.site/discord/interactions
 * 봇 서버를 따로 띄우지 않고 Convex가 슬래시 명령을 직접 받는다.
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
    return reply("모르는 명령이에요.", true);
  }

  if (env.DISCORD_GUILD_ID && interaction.guild_id !== env.DISCORD_GUILD_ID) {
    return reply("이 서버에서는 쓸 수 없어요.", true);
  }
  const discordId: string | undefined = interaction.member?.user?.id;
  if (!discordId) return reply("서버 채널 안에서만 쓸 수 있어요.", true);

  const channel = interaction.channel ?? {};
  const threadId: string = interaction.channel_id;
  const isThread = THREAD_TYPES.has(channel.type);
  const threadName: string = channel.name ?? "새 메모";

  await ctx.runMutation(internal.discord.handleMemoCommand, { discordId, threadId, threadName });

  const url = `${SITE_URL}/m/${threadId}`;
  const note = isThread ? "" : "\n(스레드 안에서 쓰면 스레드마다 따로 메모가 생겨요.)";
  return reply(`📝 **${threadName}** 메모\n${url}${note}`);
});
