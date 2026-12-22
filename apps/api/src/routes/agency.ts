import type { AgencySolicitation } from "@cc3-bboard/contracts";
import { Router } from "express";
import { z } from "zod";
import { recordAudit } from "../audit.js";
import {
  currentMembership,
  currentUser,
  requireRole,
} from "../auth/sessions.js";
import { prisma } from "../db.js";
import { HttpError, notFound, params, parse, route } from "../http.js";

const isoDate = z
  .string()
  .datetime({ offset: true })
  .transform((v) => new Date(v));

const createBody = z
  .object({
    number: z.string().trim().min(3).max(40),
    title: z.string().trim().min(5).max(200),
    summary: z.string().trim().min(10).max(600),
    description: z.string().trim().min(10).max(20_000),
    scope: z.array(z.string().trim().min(2).max(300)).max(30).default([]),
    type: z.enum(["RFP", "RFQ", "ITB", "RFI"]),
    department: z.string().trim().min(2).max(80),
    estimatedBudget: z
      .number()
      .nonnegative()
      .max(1e12)
      .nullable()
      .default(null),
    questionDeadline: isoDate.nullable().default(null),
    submissionDeadline: isoDate,
    commodityCodes: z.array(z.string().max(20)).max(20).default([]),
  })
  .refine(
    (b) => !b.questionDeadline || b.questionDeadline < b.submissionDeadline,
    {
      message: "Q&A cutoff must be before the submission deadline",
      path: ["questionDeadline"],
    },
  );

const toAgencyItem = (s: {
  id: string;
  number: string;
  title: string;
  status: AgencySolicitation["status"];
  submissionDeadline: Date | null;
  updatedAt: Date;
}): AgencySolicitation => ({
  id: s.id,
  number: s.number,
  title: s.title,
  status: s.status,
  submissionDeadline: s.submissionDeadline?.toISOString() ?? null,
  updatedAt: s.updatedAt.toISOString(),
});

export const agencyRouter = Router();
agencyRouter.use(requireRole("BUYER", "AGENCY_ADMIN"));

/** Everything the caller's agency owns, drafts included. */
agencyRouter.get(
  "/solicitations",
  route(async (req, res) => {
    const rows = await prisma.solicitation.findMany({
      where: { agencyId: currentMembership(req).organizationId },
      orderBy: { updatedAt: "desc" },
    });
    res.json(rows.map(toAgencyItem));
  }),
);

agencyRouter.post(
  "/solicitations",
  route(async (req, res) => {
    const body = parse(createBody, req.body);
    const agencyId = currentMembership(req).organizationId;
    const codes = await prisma.commodityCode.findMany({
      where: { code: { in: body.commodityCodes } },
    });
    if (codes.length !== new Set(body.commodityCodes).size)
      throw new HttpError(400, "Unknown commodity code");

    const created = await prisma.$transaction(async (tx) => {
      const sol = await tx.solicitation.create({
        data: {
          agencyId,
          authorId: currentUser(req).id,
          number: body.number,
          title: body.title,
          summary: body.summary,
          description: body.description,
          scope: body.scope,
          type: body.type,
          department: body.department,
          estimatedBudget: body.estimatedBudget,
          questionDeadline: body.questionDeadline,
          submissionDeadline: body.submissionDeadline,
          status: "DRAFT",
          commodityCodes: {
            create: codes.map((c) => ({ commodityCodeId: c.id })),
          },
        },
      });
      await recordAudit(tx, req, {
        action: "solicitation.created",
        entityType: "Solicitation",
        entityId: sol.id,
        organizationId: agencyId,
      });
      return sol;
    });
    res.status(201).json(toAgencyItem(created));
  }),
);

agencyRouter.post(
  "/solicitations/:id/publish",
  route(async (req, res) => {
    const agencyId = currentMembership(req).organizationId;
    const { id } = params(req, "id");
    const sol = await prisma.solicitation.findFirst({
      where: { id, agencyId },
    });
    // Another agency's solicitation is indistinguishable from a missing one.
    if (!sol) throw notFound("Solicitation not found");
    if (sol.status !== "DRAFT")
      throw new HttpError(409, "Only drafts can be published");
    if (
      !sol.submissionDeadline ||
      sol.submissionDeadline.getTime() <= Date.now()
    ) {
      throw new HttpError(
        422,
        "Set a submission deadline in the future before publishing",
      );
    }

    const now = new Date();
    const published = await prisma.$transaction(async (tx) => {
      const updated = await tx.solicitation.update({
        where: { id: sol.id },
        data: { status: "OPEN", publishedAt: now, publishAt: now },
      });
      await recordAudit(tx, req, {
        action: "solicitation.published",
        entityType: "Solicitation",
        entityId: sol.id,
        organizationId: agencyId,
        public: { message: `${sol.number} published: ${sol.title}` },
      });
      return updated;
    });
    res.json(toAgencyItem(published));
  }),
);
