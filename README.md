# Discord thread memos

A shared markdown memo attached to each Discord thread. Use it to write down decisions and summaries from a discussion, taking turns editing.

- Frontend: Vite + React (static site → Vercel / Cloudflare Pages / Netlify free tier)
- Backend: Convex (storage, live updates, history, Discord login, slash command)
- Memo URL: `/m/<Discord thread ID>`

## How it works

- Click **Edit** to switch to markdown on the left and a live preview on the right. Save with the button or Ctrl/Cmd+S.
- **Format** (Shift+Alt+F) tidies the markdown and aligns tables.
- When someone saves, everyone viewing the memo sees it right away.
- If someone else saves while you are editing, you get a warning and can either load their version or overwrite with yours. Nothing is overwritten silently.
- Every save keeps the previous version in **History**. Click a version to see what it changed (removed lines in red, added in green, changed words marked). History is read-only on purpose.
- Parts of a memo that changed since you last opened it (in this browser) are highlighted.
- Avatars at the top show who else has the memo open right now (yellow ring: the person editing). Under the title are the avatars of everyone who has written the memo.
- While you edit, the browser keeps a local safety copy every minute you have unsaved changes (last 5 per memo, 30 in total, in localStorage). If the tab crashed or closed, the memo shows "unsaved drafts" with **Open in editor** and **Discard**. Drafts are cleared when you save or cancel.
- Sign in with Discord. A memo opens for anyone who is a member of the Discord server it was made in. History shows Discord names.
- Memos are grouped by Discord category. The link at the top left of a memo goes to the list of memos in the same category. There is no list of all memos for regular users.
- Works across several Discord servers; each memo remembers its server and category.
- **Super admin** (Discord user IDs in `SUPER_ADMIN_DISCORD_IDS`): the home page lists every server with memos → its categories (Uncategorized included) → the category's memo list, with a Delete button on each memo. Deleted memos go to the **Trash** at the bottom of the home page, where they can be restored or deleted for good; the trash empties itself after 30 days (Convex cron). Running `/memo` in the thread again also brings its memo back. Each category shows a Fluent 3D emoji icon, guessed from its name; a super admin can click the icon on the category page to pick another.
- Type `/memo` in a thread (or a channel) and the bot replies with its memo link. There is no bot server: a Convex HTTP endpoint handles the command. Running `/memo` again refreshes the memo's category, e.g. after the channel moved.
- `/memo-view` shows the thread's memo right in Discord, visible only to you, with a **Share to channel** button. Tables are shown in a code block so their columns line up; long memos are cut at 2,000 characters with a link to the rest.
- Saving always runs Format first, so stored memos are tidy and their tables aligned.
- Links the bot posts go to `/o/<id>`, a launcher that opens the memo in one shared browser tab and closes itself, so Discord links don't pile up tabs. This needs pop-ups allowed for the site once; if they're blocked, the link just opens the memo in its own tab, and older memo tabs close themselves where the browser allows.
- Beside a memo, the last 5 memos opened in this browser are listed (localStorage).
- Light and dark mode follow your system (OS/browser) setting automatically; there is no toggle.
- Emoji: type `:` and a few letters (e.g. `:smi`) in the editor to get suggestions; ↑/↓ to choose, Enter or Tab to insert, Esc to close. Typing a full code like `:tada:` converts it directly. Emoji in memos are shown as Microsoft Fluent Emoji 3D images (from the jsDelivr CDN), falling back to the normal emoji if an image can't load. The shortcode list is built from Emojibase by `node scripts/build-emoji-data.mjs` (output committed in `src/emoji/emojis.json`).
- One minute after a save (or after the last of several saves), the thread gets a single "📝 X updated the memo" notice.

## Discord app setup (once)

`convex.config.ts` requires `AUTH_DISCORD_CLIENT_ID` and `AUTH_DISCORD_CLIENT_SECRET`, so `npx convex dev` refuses to deploy until both are set. Follow these steps in order.

1. [Discord Developer Portal](https://discord.com/developers/applications) → **New Application**.
2. On **General Information**, copy the `Application ID` and `Public Key`.
3. On **OAuth2**, copy the `Client ID` and click **Reset Secret** to get a `Client Secret`.
   Under **Redirects**, add `https://<deployment>.convex.site/oauth/discord/callback`.
   (`npx convex env get CONVEX_SITE_URL` shows the address.)
4. On **Bot**, click **Reset Token** to get the bot token.
5. On **OAuth2 → URL Generator**, pick scopes `bot` and `applications.commands` and permissions `View Channels`, `Send Messages`, `Send Messages in Threads`. Open the generated URL to invite the bot to each server.
   On **Bot**, turning off **Public Bot** keeps other people from adding it to their servers.
6. In Discord, turn on Settings → Advanced → **Developer Mode**. Right-click each server icon → **Copy Server ID**, and right-click your own name → **Copy User ID**.
7. Set the Convex environment variables:
   ```bash
   npx convex env set AUTH_DISCORD_CLIENT_ID <Client ID>
   npx convex env set AUTH_DISCORD_CLIENT_SECRET <Client Secret>
   npx convex env set DISCORD_PUBLIC_KEY <Public Key>
   npx convex env set DISCORD_BOT_TOKEN <bot token>
   npx convex env set DISCORD_GUILD_IDS <server ID>,<another server ID>
   npx convex env set SUPER_ADMIN_DISCORD_IDS <your user ID>
   # The deployed web app origin (skip for local only; defaults to http://localhost:5173)
   npx convex env set SITE_URL https://memo.example.com
   ```
8. After `npx convex dev` pushes the functions, set **General Information → Interactions Endpoint URL** to
   `https://<deployment>.convex.site/discord/interactions` and save. (Discord verifies it right away.)
9. Register the `/memo` and `/memo-view` commands (run this again whenever commands change). Add these to `.env.local` (it is not committed) and run:
   ```bash
   DISCORD_APP_ID=<Application ID>
   DISCORD_BOT_TOKEN=<bot token>
   DISCORD_GUILD_IDS=<server ID>,<another server ID>
   ```
   ```bash
   pnpm register-commands
   ```

> Dev and prod deployments have different addresses. Point the Redirect and Interactions Endpoint URL at the deployment you are using now. When you move to prod, add the prod Redirect, switch the Interactions Endpoint URL to prod, and set the environment variables again with `--prod`.

## Run locally

```bash
pnpm install
npx convex dev      # first time: log in to Convex and create a project; writes VITE_CONVEX_URL to .env.local
pnpm dev            # in another terminal
```

## Deploy (Vercel)

1. In the Convex dashboard → project → Settings, create a **Production deploy key**.
2. Import this repository in Vercel.
3. Set the Build Command to `npx convex deploy --cmd 'pnpm build'`.
4. Add the environment variable `CONVEX_DEPLOY_KEY` with the key from step 1.
5. Deploy. (`vercel.json` sends `/m/...` paths to index.html.)

Cloudflare Pages works with the same build command and environment variable, output folder `dist`. `public/_redirects` does the same job there.

## Limits

- Access is per server, not per channel: any member of the server can open any of its memos by link, including memos from channels they can't see in Discord. Don't put sensitive information in memos.
- If `DISCORD_GUILD_IDS` is empty, the app works in any server the bot is in.
- History keeps every version; the History panel shows the latest 30.
- If a thread is deleted, its memo stays and its link keeps working.
