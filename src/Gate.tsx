import { type ReactNode, useEffect, useState } from "react";
import { useAction, useConvexAuth, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useOauth, useSignInWithDiscord } from "@convex-dev/auth/methods/discord/react";
import { api } from "../convex/_generated/api";

/** Shows children only after Discord sign-in and a company server membership check. */
export default function Gate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <Centered>Checking sign-in…</Centered>;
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
        flowMessage = "Sign-in was cancelled.";
        break;
      case "EXPIRED":
        flowMessage = "Sign-in took too long. Please try again.";
        break;
      case "INVALID_FLOW":
        flowMessage = "Sign-in can't be completed here. Please try again.";
        break;
      case "OTHER_ERROR":
        flowMessage = "Something went wrong during sign-in. Please try again.";
        break;
      default:
        flowError satisfies never;
        flowMessage = "Something went wrong during sign-in.";
    }
  }

  return (
    <Centered>
      <h1>📝 Memos</h1>
      <p className="muted">Only members of the company Discord server can use this.</p>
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
              setStartError("Couldn't start Discord sign-in.");
              return;
            default:
              result.userError.error satisfies never;
              setStartError("Couldn't start Discord sign-in.");
          }
        }}
      >
        Sign in with Discord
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

  if (me === undefined || me === null) return <Centered>Loading…</Centered>;
  if (me.isMember) return <>{children}</>;

  const message = {
    checking: "Checking your company Discord server membership…",
    not_member: `${me.name} is not a member of the company Discord server.`,
    not_configured:
      "Membership checks aren't set up yet. Use /memo once in a Discord thread and you'll be let in.",
    error: "Something went wrong checking membership. Please refresh in a moment.",
  }[status];

  return (
    <Centered>
      <p>{message}</p>
      <button className="secondary" onClick={() => void signOut()}>
        Sign out
      </button>
    </Centered>
  );
}
