import { createHash, randomBytes } from "node:crypto";
import type { AuthUser, MembershipRole } from "@cc3-bboard/contracts";
import { hash, verify } from "@node-rs/argon2";
import type { CookieOptions, NextFunction, Request, Response } from "express";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError } from "../http.js";

export interface AuthContext {
  sessionId: string;
  user: AuthUser;
}

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthContext;
    membership?: AuthUser["memberships"][number];
  }
}

/* ---------- Passwords ---------- */

export const hashPassword = (password: string) => hash(password);

// Verifying against a real hash when the user doesn't exist keeps response
// timing from revealing which emails are registered.
const dummyHash = hash("timing-equalizer-not-a-real-password");

export async function verifyPassword(
  stored: string | null,
  password: string,
): Promise<boolean> {
  try {
    return await verify(stored ?? (await dummyHash), password);
  } catch {
    return false;
  }
}

/* ---------- Sessions ---------- */

const TOUCH_INTERVAL_MS = 5 * 60_000;
const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  sameSite: "lax",
  secure: config.COOKIE_SECURE,
  path: "/",
  maxAge: config.SESSION_TTL_HOURS * 3_600_000,
});

export async function startSession(
  req: Request,
  res: Response,
  userId: string,
) {
  const token = randomBytes(32).toString("base64url");
  await prisma.session.create({
    data: {
      tokenHash: sha256(token),
      userId,
      ipAddress: req.ip ?? null,
      userAgent: req.get("user-agent")?.slice(0, 300) ?? null,
      expiresAt: new Date(Date.now() + config.SESSION_TTL_HOURS * 3_600_000),
    },
  });
  res.cookie(config.SESSION_COOKIE_NAME, token, cookieOptions());
}

export async function endSession(req: Request, res: Response) {
  if (req.auth)
    await prisma.session.deleteMany({ where: { id: req.auth.sessionId } });
  res.clearCookie(config.SESSION_COOKIE_NAME, {
    ...cookieOptions(),
    maxAge: undefined,
  });
}

export async function loadUser(userId: string): Promise<AuthUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { memberships: { include: { organization: true } } },
  });
  if (!user || user.disabledAt) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    memberships: user.memberships.map((m) => ({
      organizationId: m.organizationId,
      organizationName: m.organization.name,
      organizationType: m.organization.type,
      role: m.role,
    })),
  };
}

/** Reads the session cookie, if any, and attaches `req.auth`. Never rejects. */
export async function attachSession(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  try {
    const token: unknown = req.cookies?.[config.SESSION_COOKIE_NAME];
    if (typeof token === "string" && token.length > 0) {
      const session = await prisma.session.findUnique({
        where: { tokenHash: sha256(token) },
      });
      if (session && session.expiresAt.getTime() > Date.now()) {
        const user = await loadUser(session.userId);
        if (user) {
          req.auth = { sessionId: session.id, user };
          if (Date.now() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
            await prisma.session.update({
              where: { id: session.id },
              data: { lastSeenAt: new Date() },
            });
          }
        }
      }
    }
    next();
  } catch (error) {
    next(error);
  }
}

/* ---------- Guards ---------- */

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  next(req.auth ? undefined : new HttpError(401, "Sign in required"));
}

/**
 * Requires a membership with one of `roles`. The matching membership is put on
 * `req.membership` so handlers scope every query to that organization.
 */
export const requireRole =
  (...roles: MembershipRole[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(new HttpError(401, "Sign in required"));
    const membership = req.auth.user.memberships.find((m) =>
      roles.includes(m.role),
    );
    if (!membership)
      return next(new HttpError(403, "You don't have access to this"));
    req.membership = membership;
    next();
  };

/**
 * CSRF defense in depth on top of SameSite=Lax: state-changing requests must
 * come from the web app's origin (or carry no Origin, as from server tools).
 */
export function checkOrigin(req: Request, _res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  if (origin && origin !== config.WEB_ORIGIN)
    return next(new HttpError(403, "Cross-origin request blocked"));
  next();
}

/** The membership `requireRole` matched; throws if a route forgot the guard. */
export function currentMembership(req: Request) {
  if (!req.membership)
    throw new HttpError(403, "You don't have access to this");
  return req.membership;
}

export function currentUser(req: Request) {
  if (!req.auth) throw new HttpError(401, "Sign in required");
  return req.auth.user;
}
