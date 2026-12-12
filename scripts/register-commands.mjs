// Registers the /memo slash command in each of your Discord servers. Run once per new server.
// Usage (or put these in .env.local and run `pnpm register-commands`):
//   DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... DISCORD_GUILD_IDS=id1,id2 node scripts/register-commands.mjs
const { DISCORD_APP_ID, DISCORD_BOT_TOKEN } = process.env;
const guildIds = (process.env.DISCORD_GUILD_IDS ?? process.env.DISCORD_GUILD_ID ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
if (!DISCORD_APP_ID || !DISCORD_BOT_TOKEN || guildIds.length === 0) {
  console.error("Set DISCORD_APP_ID, DISCORD_BOT_TOKEN and DISCORD_GUILD_IDS.");
  process.exit(1);
}

const commands = [
  {
    name: "memo",
    description: "Get the link to this thread's shared memo",
    type: 1,
  },
  {
    name: "memo-view",
    description: "Show this thread's memo (only you see it; you can share it)",
    type: 1,
  },
];

let failed = false;
for (const guildId of guildIds) {
  const res = await fetch(
    `https://discord.com/api/v10/applications/${DISCORD_APP_ID}/guilds/${guildId}/commands`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bot ${DISCORD_BOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
    },
  );
  if (res.ok) {
    console.log(`✔ Registered /memo in server ${guildId}.`);
  } else {
    failed = true;
    console.error(`✖ Server ${guildId}: registration failed (${res.status}):`, await res.text());
  }
}
process.exit(failed ? 1 : 0);
