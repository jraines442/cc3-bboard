import type { MembershipRole } from "@cc3-bboard/contracts";
import type { ReactNode } from "react";
import { loginHref } from "../lib/follow";
import { navigate } from "../lib/hooks";
import { hasRole, useSession } from "../lib/session";
import { Icon } from "./Icon";

/** Renders children only for users holding one of `roles`; otherwise explains why. */
export function Gate({
  roles,
  title,
  description,
  children,
}: {
  roles: MembershipRole[];
  title: string;
  description: string;
  children: ReactNode;
}) {
  const { status, user } = useSession();
  if (status === "loading") return <div className="page" aria-busy="true" />;
  if (hasRole(user, ...roles)) return <>{children}</>;

  return (
    <div className="page">
      <div className="empty gate">
        <div className="empty__glyph">
          <Icon name="lock" size={28} />
        </div>
        <h2>{title}</h2>
        <p className="muted">
          {user
            ? `You're signed in as ${user.email}, which doesn't have access here.`
            : description}
        </p>
        {!user && (
          <div className="detail__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => navigate(loginHref())}
            >
              Sign in
            </button>
            {roles.includes("VENDOR") && (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => navigate(`${loginHref()}&mode=register`)}
              >
                Register your business
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
