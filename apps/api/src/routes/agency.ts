import type { AgencySolicitation, BidOpeningView } from "@cc3-bboard/contracts";
import { Router, type Request } from "express";
import { z } from "zod";
import { recordAudit } from "../audit.js";
import {
  currentMembership,
  currentUser,
  requireRole,
} from "../auth/sessions.js";
import { prisma } from "../db.js";
import { config } from "../config.js";
import { HttpError, notFound, params, parse, route } from "../http.js";
import { classificationLabel } from "../mappers.js";
import {
  openInto,
  receiptFor,
  toSealedFile,
  UPLOAD_GRACE_MS,
} from "../sealing/service.js";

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

const sealedCountSelect = {
  _count: {
    select: { submissions: { where: { status: { not: "WITHDRAWN" } } } },
  },
} as const;

/** OPEN rows past their deadline read as CLOSED, like on the public board. */
const agencyStatus = (s: {
  status: AgencySolicitation["status"];
  submissionDeadline: Date | null;
}): AgencySolicitation["status"] =>
  s.status === "OPEN" &&
  s.submissionDeadline &&
  s.submissionDeadline.getTime() <= Date.now()
    ? "CLOSED"
    : s.status;

const toAgencyItem = (s: {
  id: string;
  number: string;
  title: string;
  status: AgencySolicitation["status"];
  submissionDeadline: Date | null;
  updatedAt: Date;
  openedAt: Date | null;
  _count?: { submissions: number };
}): AgencySolicitation => ({
  id: s.id,
  number: s.number,
  title: s.title,
  status: agencyStatus(s),
  submissionDeadline: s.submissionDeadline?.toISOString() ?? null,
  updatedAt: s.updatedAt.toISOString(),
  sealedCount: s._count?.submissions ?? 0,
  openedAt: s.openedAt?.toISOString() ?? null,
});

/** The caller's own agency's solicitation; another agency's reads as missing. */
async function ownSolicitation(req: Request) {
  const { id } = params(req, "id");
  const sol = await prisma.solicitation.findFirst({
    where: { id, agencyId: currentMembership(req).organizationId },
    include: { openedBy: { select: { name: true } }, ...sealedCountSelect },
  });
  if (!sol) throw notFound("Solicitation not found");
  return sol;
}

async function openingView(id: string): Promise<BidOpeningView> {
  const sol = await prisma.solicitation.findUniqueOrThrow({
    where: { id },
    include: {
      openedBy: { select: { name: true } },
      ...sealedCountSelect,
      submissions: {
        where: { status: "OPENED" },
        include: {
          vendor: { select: { name: true, classifications: true } },
          files: { orderBy: { createdAt: "asc" } },
        },
        orderBy: { submittedAt: "asc" },
      },
    },
  });
  return {
    id: sol.id,
    number: sol.number,
    title: sol.title,
    status: agencyStatus(sol),
    submissionDeadline: sol.submissionDeadline?.toISOString() ?? null,
    sealedCount: sol._count.submissions,
    openedAt: sol.openedAt?.toISOString() ?? null,
    openedBy: sol.openedBy?.name ?? null,
    tabulationPublishedAt: sol.tabulationPublishedAt?.toISOString() ?? null,
    // Before the opening nothing but the count leaves the vault, not even vendor names.
    bids: sol.openedAt
      ? sol.submissions.map((b) => ({
          submissionId: b.id,
          vendor: b.vendor.name,
          classifications: b.vendor.classifications.map(classificationLabel),
          receipt: receiptFor(b.id),
          submittedAt: b.submittedAt.toISOString(),
          files: b.files.map(toSealedFile),
          bidAmount: b.bidAmount === null ? null : Number(b.bidAmount),
          responsive: b.responsive,
        }))
      : null,
  };
}

const tabulationBody = z.object({
  entries: z
    .array(
      z.object({
        submissionId: z.string().min(1).max(64),
        bidAmount: z.number().nonnegative().max(1e12).nullable(),
        responsive: z.boolean(),
      }),
    )
    .max(500),
  publish: z.boolean(),
});

export const agencyRouter = Router();
agencyRouter.use(requireRole("BUYER", "AGENCY_ADMIN"));

/** Everything the caller's agency owns, drafts included. */
agencyRouter.get(
  "/solicitations",
  route(async (req, res) => {
    const rows = await prisma.solicitation.findMany({
      where: { agencyId: currentMembership(req).organizationId },
      include: sealedCountSelect,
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

/* ---------- Sealed bids: opening, files, tabulation ---------- */

agencyRouter.get(
  "/solicitations/:id/bids",
  route(async (req, res) => {
    const sol = await ownSolicitation(req);
    res.json(await openingView(sol.id));
  }),
);

/**
 * The official bid opening. Runs once, after the deadline plus the upload
 * grace window, and is recorded publicly with the opener, IP and UTC time.
 */
agencyRouter.post(
  "/solicitations/:id/open",
  route(async (req, res) => {
    const sol = await ownSolicitation(req);
    const now = new Date();
    if (sol.openedAt) throw new HttpError(409, "Bids were already opened");
    if (sol.status !== "OPEN" && sol.status !== "CLOSED")
      throw new HttpError(409, "Only closed solicitations can be opened");
    if (
      !sol.submissionDeadline ||
      now.getTime() < sol.submissionDeadline.getTime() + UPLOAD_GRACE_MS
    ) {
      throw new HttpError(
        409,
        config.BID_UPLOAD_GRACE_SECONDS > 0
          ? `Bids can be opened ${Math.ceil(config.BID_UPLOAD_GRACE_SECONDS / 60)} min after the submission deadline`
          : "Bids can't be opened before the submission deadline",
      );
    }

    await prisma.$transaction(async (tx) => {
      // Conditional update: two buyers clicking at once can't both open.
      const claimed = await tx.solicitation.updateMany({
        where: { id: sol.id, openedAt: null },
        data: {
          openedAt: now,
          openedById: currentUser(req).id,
          status: "PENDING_AWARD",
        },
      });
      if (claimed.count === 0)
        throw new HttpError(409, "Bids were already opened");
      const opened = await tx.submission.updateMany({
        where: { solicitationId: sol.id, status: "RECEIVED" },
        data: { status: "OPENED", openedAt: now },
      });
      await recordAudit(tx, req, {
        action: "bids.opened",
        entityType: "Solicitation",
        entityId: sol.id,
        organizationId: sol.agencyId,
        metadata: { bidCount: opened.count },
        public: {
          message: `${sol.number}: ${opened.count} sealed ${opened.count === 1 ? "bid" : "bids"} opened at the official bid opening`,
        },
      });
    });
    res.json(await openingView(sol.id));
  }),
);

agencyRouter.get(
  "/bids/:submissionId/files/:fileId",
  route(async (req, res) => {
    const { submissionId, fileId } = params(req, "submissionId", "fileId");
    const agencyId = currentMembership(req).organizationId;
    const file = await prisma.bidFile.findFirst({
      where: {
        id: fileId,
        submissionId,
        submission: { solicitation: { agencyId } },
      },
      include: { submission: { include: { solicitation: true } } },
    });
    if (!file) throw notFound("File not found");
    if (
      file.submission.status !== "OPENED" ||
      !file.submission.solicitation.openedAt
    ) {
      throw new HttpError(409, "Sealed until the official bid opening");
    }

    await recordAudit(prisma, req, {
      action: "bid.file_downloaded",
      entityType: "Submission",
      entityId: submissionId,
      organizationId: agencyId,
      metadata: { fileId, sha256: file.sha256 },
    });

    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${file.originalName.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
    );
    res.setHeader("X-Content-SHA256", file.sha256);
    try {
      await openInto(file, res);
    } catch (error) {
      // Headers may be out already: cut the connection so a tampered file never completes.
      console.error(`Could not open sealed file ${file.id}`, error);
      if (!res.headersSent)
        throw new HttpError(500, "The sealed file failed its integrity check");
      res.destroy();
    }
  }),
);

agencyRouter.put(
  "/solicitations/:id/tabulation",
  route(async (req, res) => {
    const sol = await ownSolicitation(req);
    const body = parse(tabulationBody, req.body);
    if (!sol.openedAt)
      throw new HttpError(409, "Run the official bid opening first");
    if (sol.status === "AWARDED" || sol.status === "CANCELED")
      throw new HttpError(409, "The bid tab is final once awarded or canceled");

    const opened = await prisma.submission.findMany({
      where: { solicitationId: sol.id, status: "OPENED" },
      select: { id: true },
    });
    const ids = new Set(opened.map((o) => o.id));
    if (body.entries.some((e) => !ids.has(e.submissionId)))
      throw new HttpError(
        400,
        "Every entry must be an opened bid on this solicitation",
      );

    const wasPublished = !!sol.tabulationPublishedAt;
    const publishNow = body.publish && !wasPublished;
    await prisma.$transaction(async (tx) => {
      for (const e of body.entries) {
        await tx.submission.update({
          where: { id: e.submissionId },
          data: { bidAmount: e.bidAmount, responsive: e.responsive },
        });
      }
      if (publishNow) {
        await tx.solicitation.update({
          where: { id: sol.id },
          data: { tabulationPublishedAt: new Date() },
        });
      }
      // Once public, every change to the tab is itself public.
      await recordAudit(tx, req, {
        action: publishNow
          ? "tabulation.published"
          : wasPublished
            ? "tabulation.updated"
            : "tabulation.saved",
        entityType: "Solicitation",
        entityId: sol.id,
        organizationId: sol.agencyId,
        metadata: { entries: body.entries.length },
        ...(publishNow || wasPublished
          ? {
              public: {
                message: publishNow
                  ? `${sol.number}: bid tabulation published`
                  : `${sol.number}: bid tabulation updated`,
              },
            }
          : {}),
      });
    });
    res.json(await openingView(sol.id));
  }),
);
