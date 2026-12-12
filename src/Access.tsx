import { useEffect, useState } from "react";
import { useAction } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../convex/_generated/api";
import { Centered } from "./Gate";

/**
 * Shown when a page answers "needs_check": asks the bot whether the user is in the
 * memo's Discord server. On success the page's query re-runs and this disappears.
 */
export function MembershipCheck({ guildId }: { guildId: string }) {
  const verify = useAction(api.discord.verifyMembership);
  const { signOut } = useAuthActions();
  const [status, setStatus] = useState<"checking" | "not_member" | "not_configured" | "error">(
    "checking",
  );

  useEffect(() => {
    let cancelled = false;
    verify({ guildId })
      .then((r) => {
        if (!cancelled && r !== "member") setStatus(r);
      })
      .catch(() => !cancelled && setStatus("error"));
    return () => {
      cancelled = true;
    };
  }, [guildId, verify]);

  const message = {
    checking: "Checking your Discord server membership…",
    not_member: "This memo belongs to a Discord server you're not a member of.",
    not_configured:
      "Membership checks aren't set up yet. Use /memo once in that Discord server and you'll be let in.",
    error: "Something went wrong checking membership. Please refresh in a moment.",
  }[status];

  return (
    <Centered>
      <p>{message}</p>
      {status !== "checking" && (
        <button className="secondary" onClick={() => void signOut()}>
          Sign out
        </button>
      )}
    </Centered>
  );
}

export function NotFound({ what }: { what: string }) {
  return (
    <Centered>
      <p>This {what} doesn't exist (it may have been deleted).</p>
    </Centered>
  );
}
