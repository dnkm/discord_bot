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
- 지금은 이름을 처음 저장할 때 한 번 물어봐요. 디스코드 로그인은 2단계에서 붙여요.

## 로컬에서 실행

```bash
npm install
npx convex dev      # 처음 한 번 Convex 로그인 + 프로젝트 생성, .env.local 에 VITE_CONVEX_URL 이 생겨요
npm run dev         # 다른 터미널에서
```

## 배포 (Vercel 예시)

1. Convex 대시보드 → 프로젝트 → Settings → **Production deploy key** 를 만들어요.
2. Vercel 에서 이 저장소를 Import 해요.
3. Build Command 를 `npx convex deploy --cmd 'npm run build'` 로 바꿔요.
4. 환경 변수 `CONVEX_DEPLOY_KEY` 에 1번의 키를 넣어요.
5. Deploy. (`vercel.json` 이 `/m/...` 주소를 index.html 로 넘겨줘요.)

Cloudflare Pages 도 같은 빌드 명령과 환경 변수로 되고, 출력 폴더는 `dist` 예요. `public/_redirects` 가 같은 역할을 해요.
