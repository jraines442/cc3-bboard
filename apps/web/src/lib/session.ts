import type { AuthUser, MembershipRole } from "@cc3-bboard/contracts";
import { useSyncExternalStore } from "react";
import { api } from "./api";

/**
 * Who is signed in, plus the bids they follow. One store shared by every
 * component; the session itself lives server-side in an httpOnly cookie.
 */
interface SessionState {
  status: "loading" | "ready";
  user: AuthUser | null;
  following: ReadonlySet<string>;
}

let state: SessionState = {
  status: "loading",
  user: null,
  following: new Set(),
};
const listeners = new Set<() => void>();

function set(next: Partial<SessionState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

async function loadFollows(user: AuthUser | null) {
  if (!user) return new Set<string>();
  const { solicitationIds } = await api.follows();
  return new Set(solicitationIds);
}

export async function refreshSession() {
  const { user } = await api.me();
  set({ status: "ready", user, following: await loadFollows(user) });
  return user;
}

export async function signIn(email: string, password: string) {
  const { user } = await api.login({ email, password });
  set({ status: "ready", user, following: await loadFollows(user) });
  return user;
}

export async function registerVendor(
  input: Parameters<typeof api.register>[0],
) {
  const { user } = await api.register(input);
  set({ status: "ready", user, following: new Set() });
  return user;
}

export async function signOut() {
  await api.logout().catch(() => undefined);
  set({ user: null, following: new Set() });
}

/** Follow or unfollow; returns the new state. Callers check `user` first. */
export async function toggleFollow(solicitationId: string): Promise<boolean> {
  const next = new Set(state.following);
  const nowFollowing = !next.has(solicitationId);
  if (nowFollowing) next.add(solicitationId);
  else next.delete(solicitationId);
  const previous = state.following;
  set({ following: next }); // optimistic
  try {
    await (nowFollowing
      ? api.follow(solicitationId)
      : api.unfollow(solicitationId));
    return nowFollowing;
  } catch (error) {
    set({ following: previous });
    throw error;
  }
}

export function useSession(): SessionState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

export const hasRole = (user: AuthUser | null, ...roles: MembershipRole[]) =>
  !!user?.memberships.some((m) => roles.includes(m.role));

export const membershipFor = (
  user: AuthUser | null,
  ...roles: MembershipRole[]
) => user?.memberships.find((m) => roles.includes(m.role)) ?? null;

void refreshSession().catch(() => set({ status: "ready", user: null }));
