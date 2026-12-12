import { type ReactNode, useEffect, useState } from "react";
import { useAction, useConvexAuth, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useOauth, useSignInWithDiscord } from "@convex-dev/auth/methods/discord/react";
import { api } from "../convex/_generated/api";

/** 디스코드 로그인 + 회사 서버 멤버 확인을 통과해야 children 을 보여준다. */
export default function Gate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <Centered>로그인 확인 중…</Centered>;
  if (!isAuthenticated) return <SignIn />;
  return <MemberCheck>{children}</MemberCheck>;
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="centered">{children}</div>;
}

function SignIn() {
  const { signIn } = useSignInWithDiscord(api.auth);
  const { flowError } = useOauth();
  const [startError, setStartError] = useState<string | null>(null);

  let flowMessage: string | null = null;
  if (flowError !== null) {
    switch (flowError.error) {
      case "ACCESS_DENIED":
        flowMessage = "로그인을 취소했어요.";
        break;
      case "EXPIRED":
        flowMessage = "로그인 시간이 지났어요. 다시 시도해 주세요.";
        break;
      case "INVALID_FLOW":
        flowMessage = "여기서는 로그인을 마칠 수 없어요. 다시 시도해 주세요.";
        break;
      case "OTHER_ERROR":
        flowMessage = "로그인 중 문제가 생겼어요. 다시 시도해 주세요.";
        break;
      default:
        flowError satisfies never;
        flowMessage = "로그인 중 문제가 생겼어요.";
    }
  }

  return (
    <Centered>
      <h1>📝 메모장</h1>
      <p className="muted">회사 디스코드 서버 멤버만 쓸 수 있어요.</p>
      {(flowMessage ?? startError) && <p className="error">{flowMessage ?? startError}</p>}
      <button
        className="discord"
        onClick={async () => {
          setStartError(null);
          const result = await signIn();
          if (result.status === "redirect") return;
          switch (result.userError.error) {
            case "OTHER_ERROR":
              console.error(result.userError.cause);
              setStartError("디스코드 로그인을 시작하지 못했어요.");
              return;
            default:
              result.userError.error satisfies never;
              setStartError("디스코드 로그인을 시작하지 못했어요.");
          }
        }}
      >
        디스코드로 로그인
      </button>
    </Centered>
  );
}

function MemberCheck({ children }: { children: ReactNode }) {
  const me = useQuery(api.users.me);
  const verify = useAction(api.discord.verifyMembership);
  const { signOut } = useAuthActions();
  const [status, setStatus] = useState<"checking" | "not_member" | "not_configured" | "error">(
    "checking",
  );

  const needsCheck = me !== undefined && me !== null && !me.isMember;
  useEffect(() => {
    if (!needsCheck) return;
    let cancelled = false;
    verify()
      .then((r) => {
        if (!cancelled && r !== "member") setStatus(r);
      })
      .catch(() => !cancelled && setStatus("error"));
    return () => {
      cancelled = true;
    };
  }, [needsCheck, verify]);

  if (me === undefined || me === null) return <Centered>불러오는 중…</Centered>;
  if (me.isMember) return <>{children}</>;

  const message = {
    checking: "회사 디스코드 서버 멤버인지 확인하고 있어요…",
    not_member: `${me.name}님은 회사 디스코드 서버 멤버가 아니에요.`,
    not_configured:
      "아직 서버 멤버 확인이 설정되지 않았어요. 디스코드 스레드에서 /memo 를 한 번 쓰면 바로 들어올 수 있어요.",
    error: "멤버 확인 중 문제가 생겼어요. 잠시 뒤 새로고침해 주세요.",
  }[status];

  return (
    <Centered>
      <p>{message}</p>
      <button className="secondary" onClick={() => void signOut()}>
        로그아웃
      </button>
    </Centered>
  );
}
