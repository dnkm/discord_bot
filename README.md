# 디스코드 스레드 메모장

디스코드 스레드마다 하나씩 붙는 마크다운 메모장이에요. 대화하다 나온 결론과 요약을 번갈아 정리하는 용도예요.

- 프런트엔드: Vite + React (정적 사이트 → Vercel / Cloudflare Pages / Netlify 무료 플랜)
- 백엔드: Convex (메모 저장, 실시간 반영, 수정 기록)
- 메모 주소: `/m/<디스코드 스레드 ID>`

## 동작 방식

- 보기 모드에서 "편집"을 누르면 왼쪽 마크다운, 오른쪽 미리보기로 바뀌어요. 저장은 버튼이나 Ctrl/Cmd+S.
- 누가 저장하면 다른 사람 화면에도 바로 반영돼요.
- 내가 편집하는 사이 다른 사람이 먼저 저장하면 경고가 뜨고, "새 버전 불러오기" 또는 "내 버전으로 덮어쓰기"를 고를 수 있어요. 말없이 덮어써지는 일은 없어요.
- 저장할 때마다 이전 버전이 수정 기록에 남고, "이 버전으로 편집"으로 되돌릴 수 있어요.
- 디스코드 계정으로 로그인하고, 회사 디스코드 서버 멤버만 들어올 수 있어요. 수정 기록에는 디스코드 이름이 남아요.
- 스레드에서 `/memo` 를 치면 봇이 그 스레드 전용 메모 링크를 답장해요. 봇 서버는 따로 없고 Convex HTTP 엔드포인트가 명령을 받아요.
- 메모를 저장하면 1분 뒤(그 사이 또 저장하면 마지막 저장 기준) 스레드에 "📝 ○○님이 메모를 업데이트했어요" 알림이 한 번 올라가요.

## 디스코드 앱 설정 (처음 한 번)

`convex.config.ts` 가 `AUTH_DISCORD_CLIENT_ID`, `AUTH_DISCORD_CLIENT_SECRET` 을 필수로 요구해서, 이 둘을 넣기 전에는 `npx convex dev` 가 배포를 거부해요. 순서대로 하면 돼요.

1. [Discord Developer Portal](https://discord.com/developers/applications) → **New Application**.
2. **General Information** 에서 `Application ID` 와 `Public Key` 를 복사해요.
3. **OAuth2** 에서 `Client ID` 를 복사하고 **Reset Secret** 으로 `Client Secret` 을 만들어요.
   **Redirects** 에 `https://<배포이름>.convex.site/oauth/discord/callback` 을 추가해요.
   (`npx convex env get CONVEX_SITE_URL` 로 주소를 볼 수 있어요.)
4. **Bot** 에서 **Reset Token** 으로 봇 토큰을 만들어요.
5. **OAuth2 → URL Generator** 에서 scope `bot`, `applications.commands`, 권한 `View Channels`, `Send Messages`, `Send Messages in Threads` 를 고르고, 나온 URL 로 회사 서버에 봇을 초대해요.
6. 디스코드 설정 → 고급 → **개발자 모드** 를 켜고, 서버 아이콘 우클릭 → **서버 ID 복사**.
7. Convex 환경 변수를 넣어요.
   ```bash
   npx convex env set AUTH_DISCORD_CLIENT_ID <Client ID>
   npx convex env set AUTH_DISCORD_CLIENT_SECRET <Client Secret>
   npx convex env set DISCORD_PUBLIC_KEY <Public Key>
   npx convex env set DISCORD_BOT_TOKEN <봇 토큰>
   npx convex env set DISCORD_GUILD_ID <서버 ID>
   # 배포한 웹 주소 (로컬만 쓸 땐 생략, 기본값 http://localhost:5173)
   npx convex env set SITE_URL https://memo.example.com
   ```
8. `npx convex dev` 로 함수를 올린 뒤, Developer Portal **General Information → Interactions Endpoint URL** 에
   `https://<배포이름>.convex.site/discord/interactions` 를 넣고 저장해요. (디스코드가 바로 검증 요청을 보내요.)
9. `/memo` 명령을 등록해요. `.env.local` 에 아래 세 줄을 추가하고 실행해요. (`.env.local` 은 git 에 안 올라가요.)
   ```bash
   DISCORD_APP_ID=<Application ID>
   DISCORD_BOT_TOKEN=<봇 토큰>
   DISCORD_GUILD_ID=<서버 ID>
   ```
   ```bash
   pnpm register-commands
   ```

> dev 배포와 prod 배포는 주소가 달라요. Interactions Endpoint URL 과 Redirect 는 지금 쓰는 배포 기준으로 넣고, 나중에 prod 로 옮길 때 prod 주소로 바꾸거나 Redirect 를 하나 더 추가하세요. 환경 변수도 `--prod` 를 붙여 prod 에 따로 넣어야 해요.

## 로컬에서 실행

```bash
pnpm install
npx convex dev      # 처음 한 번 Convex 로그인 + 프로젝트 생성, .env.local 에 VITE_CONVEX_URL 이 생겨요
pnpm dev            # 다른 터미널에서
```

## 배포 (Vercel 예시)

1. Convex 대시보드 → 프로젝트 → Settings → **Production deploy key** 를 만들어요.
2. Vercel 에서 이 저장소를 Import 해요.
3. Build Command 를 `npx convex deploy --cmd 'pnpm build'` 로 바꿔요.
4. 환경 변수 `CONVEX_DEPLOY_KEY` 에 1번의 키를 넣어요.
5. Deploy. (`vercel.json` 이 `/m/...` 주소를 index.html 로 넘겨줘요.)

Cloudflare Pages 도 같은 빌드 명령과 환경 변수로 되고, 출력 폴더는 `dist` 예요. `public/_redirects` 가 같은 역할을 해요.
