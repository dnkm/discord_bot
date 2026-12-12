import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config.js";
import authDiscord from "@convex-dev/auth/components/discord/convex.config.js";

const app = defineApp({
  env: {
    // Discord sign-in (Developer Portal → OAuth2)
    AUTH_DISCORD_CLIENT_ID: v.string(),
    AUTH_DISCORD_CLIENT_SECRET: v.string(),
    // Web app origin. Defaults to http://localhost:5173
    SITE_URL: v.optional(v.string()),
    // /memo command (Developer Portal → General Information → Public Key)
    DISCORD_PUBLIC_KEY: v.optional(v.string()),
    // Bot token for membership checks and thread notices (Developer Portal → Bot)
    DISCORD_BOT_TOKEN: v.optional(v.string()),
    // Company Discord server ID. Only its members can access memos.
    DISCORD_GUILD_ID: v.optional(v.string()),
  },
});

app.use(auth);

// Redirect URI: https://<deployment>.convex.site/oauth/discord/callback
app.use(authDiscord, {
  httpPrefix: "/oauth/discord",
  env: {
    CLIENT_ID: app.env.AUTH_DISCORD_CLIENT_ID,
    CLIENT_SECRET: app.env.AUTH_DISCORD_CLIENT_SECRET,
  },
});

export default app;
