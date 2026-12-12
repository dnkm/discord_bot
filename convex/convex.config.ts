import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config.js";
import authDiscord from "@convex-dev/auth/components/discord/convex.config.js";

const app = defineApp({
  env: {
    // 디스코드 로그인 (Developer Portal → OAuth2)
    AUTH_DISCORD_CLIENT_ID: v.string(),
    AUTH_DISCORD_CLIENT_SECRET: v.string(),
    // 웹 화면 주소. 없으면 http://localhost:5173
    SITE_URL: v.optional(v.string()),
    // /memo 명령 (Developer Portal → General Information 의 Public Key)
    DISCORD_PUBLIC_KEY: v.optional(v.string()),
    // 멤버 확인과 스레드 알림용 봇 토큰 (Developer Portal → Bot)
    DISCORD_BOT_TOKEN: v.optional(v.string()),
    // 회사 디스코드 서버 ID. 이 서버 멤버만 메모를 볼 수 있어요.
    DISCORD_GUILD_ID: v.optional(v.string()),
  },
});

app.use(auth);

// 리디렉트 URI: https://<deployment>.convex.site/oauth/discord/callback
app.use(authDiscord, {
  httpPrefix: "/oauth/discord",
  env: {
    CLIENT_ID: app.env.AUTH_DISCORD_CLIENT_ID,
    CLIENT_SECRET: app.env.AUTH_DISCORD_CLIENT_SECRET,
  },
});

export default app;
