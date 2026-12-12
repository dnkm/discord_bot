import { type ReactNode, useState } from "react";
import { useConvexAuth } from "convex/react";
import { useOauth, useSignInWithDiscord } from "@convex-dev/auth/methods/discord/react";
import { api } from "../convex/_generated/api";

/** Shows children only after Discord sign-in. Server membership is checked per page. */
export default function Gate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <Centered>Checking sign-in…</Centered>;
  if (!isAuthenticated) return <SignIn />;
  return <>{children}</>;
}

export function Centered({ children }: { children: ReactNode }) {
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
      <p className="muted">Sign in with the Discord account you use on your team's server.</p>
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
