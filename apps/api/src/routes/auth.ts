import type { MeResponse } from "@cc3-bboard/contracts";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { recordAudit } from "../audit.js";
import {
  endSession,
  hashPassword,
  loadUser,
  requireAuth,
  startSession,
  verifyPassword,
} from "../auth/sessions.js";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError, parse, route } from "../http.js";
import { classificationFromLabel } from "../mappers.js";

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(12, "Use at least 12 characters").max(200);

const loginBody = z.object({ email, password: z.string().min(1).max(200) });
const registerBody = z.object({
  name: z.string().trim().min(2).max(120),
  email,
  password,
  organizationName: z.string().trim().min(2).max(160),
  classifications: z
    .array(z.enum(["Small Business", "MBE", "WBE", "SDVOSB", "Local Vendor"]))
    .max(5)
    .default([]),
});

const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);

export const authRouter = Router();

authRouter.use(
  ["/login", "/register"],
  rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MINUTES * 60_000,
    limit: config.AUTH_RATE_LIMIT_MAX,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many attempts. Try again later." },
  }),
);

authRouter.get(
  "/me",
  route(async (req, res) => {
    res.json({ user: req.auth?.user ?? null } satisfies MeResponse);
  }),
);

authRouter.post(
  "/login",
  route(async (req, res) => {
    const body = parse(loginBody, req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    const ok = await verifyPassword(user?.passwordHash ?? null, body.password);
    if (!user || !ok || user.disabledAt) {
      await recordAudit(prisma, req, {
        action: "auth.login_failed",
        entityType: "User",
        entityId: user?.id ?? "unknown",
        metadata: { email: body.email },
      });
      throw new HttpError(401, "Invalid email or password");
    }
    await startSession(req, res, user.id);
    await recordAudit(prisma, req, {
      action: "auth.login",
      entityType: "User",
      entityId: user.id,
      actorId: user.id,
    });
    res.json({ user: await loadUser(user.id) } satisfies MeResponse);
  }),
);

authRouter.post(
  "/register",
  route(async (req, res) => {
    const body = parse(registerBody, req.body);
    const existing = await prisma.user.findUnique({
      where: { email: body.email },
    });
    if (existing)
      throw new HttpError(409, "An account with that email already exists");

    const passwordHash = await hashPassword(body.password);
    const user = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          type: "VENDOR",
          name: body.organizationName,
          slug: `${slugify(body.organizationName)}-${Date.now().toString(36)}`,
          classifications: body.classifications.map(classificationFromLabel),
        },
      });
      const created = await tx.user.create({
        data: {
          email: body.email,
          name: body.name,
          passwordHash,
          memberships: { create: { organizationId: org.id, role: "VENDOR" } },
        },
      });
      await recordAudit(tx, req, {
        action: "vendor.registered",
        entityType: "Organization",
        entityId: org.id,
        organizationId: org.id,
        actorId: created.id,
      });
      return created;
    });

    await startSession(req, res, user.id);
    res
      .status(201)
      .json({ user: await loadUser(user.id) } satisfies MeResponse);
  }),
);

authRouter.post(
  "/logout",
  requireAuth,
  route(async (req, res) => {
    await endSession(req, res);
    res.status(204).end();
  }),
);
