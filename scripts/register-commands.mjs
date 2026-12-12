// 디스코드에 /memo 슬래시 명령을 등록한다. 한 번만 실행하면 돼요.
// 사용법:
//   DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... DISCORD_GUILD_ID=... node scripts/register-commands.mjs
const { DISCORD_APP_ID, DISCORD_BOT_TOKEN, DISCORD_GUILD_ID } = process.env;
if (!DISCORD_APP_ID || !DISCORD_BOT_TOKEN || !DISCORD_GUILD_ID) {
  console.error("DISCORD_APP_ID, DISCORD_BOT_TOKEN, DISCORD_GUILD_ID 를 모두 넣어 주세요.");
  process.exit(1);
}

const commands = [
  {
    name: "memo",
    description: "이 스레드의 공유 메모 링크를 보여줘요",
    type: 1,
  },
];

const res = await fetch(
  `https://discord.com/api/v10/applications/${DISCORD_APP_ID}/guilds/${DISCORD_GUILD_ID}/commands`,
  {
    method: "PUT",
    headers: {
      Authorization: `Bot ${DISCORD_BOT_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
  },
);
if (!res.ok) {
  console.error(`등록 실패 (${res.status}):`, await res.text());
  process.exit(1);
}
console.log("✔ /memo 명령을 등록했어요.");
