import { navigate } from "./hooks";
import { toggleFollow, useSession } from "./session";
import { useToast } from "./toast";

/** Signed-out users are sent to sign in, then back to where they were. */
export function loginHref() {
  const here = window.location.hash.replace(/^#/, "") || "/";
  return `/login?next=${encodeURIComponent(here)}`;
}

export function useFollow(solicitationId: string, number: string) {
  const { user, following } = useSession();
  const toast = useToast();
  const isFollowing = following.has(solicitationId);

  const toggle = () => {
    if (!user) {
      toast("Sign in to follow bids and get every addendum.");
      navigate(loginHref());
      return;
    }
    toggleFollow(solicitationId)
      .then((on) =>
        toast(
          on
            ? `Following ${number}. Addenda and Q&A answers will notify you.`
            : `Unfollowed ${number}.`,
        ),
      )
      .catch((error: unknown) =>
        toast(
          error instanceof Error ? error.message : "Couldn't update follow.",
        ),
      );
  };

  return { isFollowing, toggle };
}
