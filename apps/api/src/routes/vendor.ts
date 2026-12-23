import type {
  FollowsResponse,
  VendorPortalResponse,
} from "@cc3-bboard/contracts";
import { Router } from "express";
import { recordAudit } from "../audit.js";
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireRole,
} from "../auth/sessions.js";
import { prisma } from "../db.js";
import { notFound, params, route } from "../http.js";
import { receiptFor } from "../sealing/service.js";
import {
  classificationLabel,
  PUBLIC_STATUSES,
  summaryInclude,
  toSummary,
} from "../mappers.js";

export const vendorRouter = Router();

vendorRouter.get(
  "/vendor/portal",
  requireRole("VENDOR"),
  route(async (req, res) => {
    const orgId = currentMembership(req).organizationId;
    const now = new Date();
    const org = await prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      include: { commodityCodes: { include: { commodityCode: true } } },
    });
    const codeIds = org.commodityCodes.map((c) => c.commodityCodeId);

    const [matches, submissions] = await Promise.all([
      prisma.solicitation.findMany({
        where: {
          status: "OPEN",
          submissionDeadline: { gt: now },
          commodityCodes: { some: { commodityCodeId: { in: codeIds } } },
        },
        include: summaryInclude,
        orderBy: { submissionDeadline: "asc" },
      }),
      prisma.submission.findMany({
        where: { vendorId: orgId, status: { not: "WITHDRAWN" } },
        include: { solicitation: { include: summaryInclude } },
        orderBy: { submittedAt: "desc" },
      }),
    ]);

    const body: VendorPortalResponse = {
      vendor: {
        id: org.id,
        name: org.name,
        classifications: org.classifications.map(classificationLabel),
        commodityCodes: org.commodityCodes.map(({ commodityCode: c }) => ({
          scheme: c.scheme === "NAICS" ? "NAICS" : "NIGP",
          code: c.code,
          title: c.title,
        })),
      },
      matches: matches.map((m) => toSummary(m, now.getTime())),
      bids: submissions.map((s) => ({
        solicitationId: s.solicitationId,
        submittedAt: s.submittedAt.toISOString(),
        receipt: receiptFor(s.id),
        solicitation: toSummary(s.solicitation, now.getTime()),
      })),
    };
    res.json(body);
  }),
);

/* ---------- Following (any signed-in user) ---------- */

vendorRouter.get(
  "/me/follows",
  requireAuth,
  route(async (req, res) => {
    const rows = await prisma.follow.findMany({
      where: { userId: currentUser(req).id },
      select: { solicitationId: true },
    });
    res.json({
      solicitationIds: rows.map((r) => r.solicitationId),
    } satisfies FollowsResponse);
  }),
);

vendorRouter.put(
  "/solicitations/:id/follow",
  requireAuth,
  route(async (req, res) => {
    const userId = currentUser(req).id;
    const { id } = params(req, "id");
    const sol = await prisma.solicitation.findFirst({
      where: { id, status: { in: [...PUBLIC_STATUSES] } },
      select: { id: true },
    });
    if (!sol) throw notFound("Solicitation not found");
    await prisma.follow.upsert({
      where: { userId_solicitationId: { userId, solicitationId: sol.id } },
      create: { userId, solicitationId: sol.id },
      update: {},
    });
    await recordAudit(prisma, req, {
      action: "solicitation.followed",
      entityType: "Solicitation",
      entityId: sol.id,
    });
    res.status(204).end();
  }),
);

vendorRouter.delete(
  "/solicitations/:id/follow",
  requireAuth,
  route(async (req, res) => {
    const { id } = params(req, "id");
    await prisma.follow.deleteMany({
      where: { userId: currentUser(req).id, solicitationId: id },
    });
    res.status(204).end();
  }),
);
