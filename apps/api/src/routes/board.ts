import type {
  ActivityItem,
  BoardStats,
  Facet,
  PlanHolderAccessResponse,
  SolicitationListResponse,
} from "@cc3-bboard/contracts";
import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { recordAudit } from "../audit.js";
import { currentMembership, requireRole } from "../auth/sessions.js";
import { prisma } from "../db.js";
import { notFound, params, parse, route } from "../http.js";
import {
  detailInclude,
  effectiveStatus,
  PUBLIC_STATUSES,
  summaryInclude,
  toDetail,
  toSummary,
} from "../mappers.js";

const WEEK_MS = 7 * 24 * 3_600_000;

const listQuery = z.object({
  q: z.string().trim().max(120).optional(),
  status: z
    .enum(["ACTIVE", "OPEN", "CLOSED", "PENDING_AWARD", "AWARDED", "CANCELED"])
    .optional(),
  type: z.enum(["RFP", "RFQ", "ITB", "RFI"]).optional(),
  department: z.string().max(80).optional(),
  code: z.string().max(20).optional(),
  sort: z.enum(["deadline", "newest", "budget"]).default("deadline"),
});

const ACTIVITY_KIND: Record<string, ActivityItem["kind"]> = {
  "solicitation.published": "published",
  "addendum.published": "addendum",
  "question.published": "qa",
  "submission.received": "submission",
  "solicitation.closed": "opening",
  "bids.opened": "opening",
  "tabulation.published": "opening",
  "tabulation.updated": "opening",
  "award.published": "award",
};

function textWhere(q: string | undefined): Prisma.SolicitationWhereInput {
  if (!q) return {};
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 8);
  return {
    AND: terms.map((term) => {
      const contains = { contains: term, mode: "insensitive" as const };
      return {
        OR: [
          { title: contains },
          { number: contains },
          { summary: contains },
          { department: contains },
          { agency: { name: contains } },
          {
            commodityCodes: {
              some: {
                commodityCode: {
                  OR: [{ code: contains }, { title: contains }],
                },
              },
            },
          },
        ],
      };
    }),
  };
}

/** Status filter with "closed" meaning closed in effect (an OPEN row past its deadline counts). */
function statusWhere(
  status: z.infer<typeof listQuery>["status"],
  now: Date,
): Prisma.SolicitationWhereInput {
  if (!status) return {};
  if (status === "ACTIVE" || status === "OPEN")
    return { status: "OPEN", submissionDeadline: { gt: now } };
  if (status === "CLOSED") {
    return {
      OR: [
        { status: "CLOSED" },
        { status: "OPEN", submissionDeadline: { lte: now } },
      ],
    };
  }
  return { status };
}

export const boardRouter = Router();

boardRouter.get(
  "/solicitations",
  route(async (req, res) => {
    const { q, status, type, department, code, sort } = parse(
      listQuery,
      req.query,
    );
    const now = new Date();
    const searched: Prisma.SolicitationWhereInput = {
      status: { in: [...PUBLIC_STATUSES] },
      ...textWhere(q),
    };
    const where: Prisma.SolicitationWhereInput = {
      AND: [
        searched,
        statusWhere(status, now),
        type ? { type } : {},
        department ? { department } : {},
        code ? { commodityCodes: { some: { commodityCode: { code } } } } : {},
      ],
    };

    const [rows, facetRows] = await Promise.all([
      prisma.solicitation.findMany({ where, include: summaryInclude }),
      // Facets reflect the text search only, so chip counts stay stable while filtering.
      prisma.solicitation.findMany({
        where: searched,
        select: {
          status: true,
          type: true,
          department: true,
          submissionDeadline: true,
        },
      }),
    ]);

    const items = rows.map((r) => toSummary(r, now.getTime()));
    const isActive = (s: (typeof items)[number]) => s.status === "OPEN";
    items.sort((a, b) => {
      if (sort === "newest") return b.publishedAt.localeCompare(a.publishedAt);
      if (sort === "budget")
        return (b.estimatedBudget ?? 0) - (a.estimatedBudget ?? 0);
      if (isActive(a) !== isActive(b)) return isActive(a) ? -1 : 1;
      return isActive(a)
        ? a.submissionDeadline.localeCompare(b.submissionDeadline)
        : b.submissionDeadline.localeCompare(a.submissionDeadline);
    });

    const facet = (values: string[]): Facet[] => {
      const counts = new Map<string, number>();
      for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
      return [...counts]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count);
    };

    const body: SolicitationListResponse = {
      items,
      total: items.length,
      facets: {
        status: facet(
          facetRows.map((r) =>
            effectiveStatus(r.status, r.submissionDeadline, now.getTime()),
          ),
        ),
        type: facet(facetRows.map((r) => r.type)),
        department: facet(facetRows.map((r) => r.department ?? "General")),
      },
    };
    res.json(body);
  }),
);

boardRouter.get(
  "/solicitations/:id",
  route(async (req, res) => {
    const { id } = params(req, "id");
    const row = await prisma.solicitation.findFirst({
      where: { id, status: { in: [...PUBLIC_STATUSES] } },
      include: detailInclude,
    });
    if (!row) throw notFound("Solicitation not found");
    res.json(toDetail(row));
  }),
);

/** Registered vendors download documents; each first access makes them a plan holder. */
boardRouter.post(
  "/solicitations/:id/documents/:documentId/access",
  requireRole("VENDOR"),
  route(async (req, res) => {
    const vendorId = currentMembership(req).organizationId;
    const { id: solicitationId, documentId } = params(req, "id", "documentId");
    const doc = await prisma.document.findFirst({
      where: {
        id: documentId,
        solicitationId,
        visibility: "PUBLIC",
        solicitation: { status: { in: [...PUBLIC_STATUSES] } },
      },
    });
    if (!doc) throw notFound("Document not found");

    const count = await prisma.$transaction(async (tx) => {
      const existing = await tx.planHolder.findUnique({
        where: {
          solicitationId_organizationId: {
            solicitationId: solicitationId,
            organizationId: vendorId,
          },
        },
      });
      if (!existing) {
        await tx.planHolder.create({
          data: { solicitationId: solicitationId, organizationId: vendorId },
        });
      }
      await recordAudit(tx, req, {
        action: "document.accessed",
        entityType: "Document",
        entityId: doc.id,
        organizationId: vendorId,
        metadata: { solicitationId: solicitationId, firstAccess: !existing },
      });
      return tx.planHolder.count({ where: { solicitationId: solicitationId } });
    });

    res.json({
      planHolderCount: count,
      url: null,
    } satisfies PlanHolderAccessResponse);
  }),
);

boardRouter.get(
  "/stats",
  route(async (_req, res) => {
    const now = new Date();
    const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    const openWhere = {
      status: "OPEN" as const,
      submissionDeadline: { gt: now },
    };
    const [
      openCount,
      closingThisWeek,
      openValue,
      awarded,
      registeredVendors,
      agencies,
    ] = await Promise.all([
      prisma.solicitation.count({ where: openWhere }),
      prisma.solicitation.count({
        where: {
          status: "OPEN",
          submissionDeadline: {
            gt: now,
            lt: new Date(now.getTime() + WEEK_MS),
          },
        },
      }),
      prisma.solicitation.aggregate({
        where: openWhere,
        _sum: { estimatedBudget: true },
      }),
      prisma.solicitation.aggregate({
        where: { status: "AWARDED", awardedAt: { gte: yearStart } },
        _sum: { awardAmount: true },
      }),
      prisma.organization.count({ where: { type: "VENDOR" } }),
      prisma.organization.count({ where: { type: "AGENCY" } }),
    ]);
    const body: BoardStats = {
      openCount,
      closingThisWeek,
      openValue: Number(openValue._sum.estimatedBudget ?? 0),
      awardedYtdValue: Number(awarded._sum.awardAmount ?? 0),
      registeredVendors,
      agencies,
    };
    res.json(body);
  }),
);

boardRouter.get(
  "/activity",
  route(async (_req, res) => {
    const rows = await prisma.auditLog.findMany({
      where: {
        metadata: { path: ["public"], equals: true },
        entityType: "Solicitation",
      },
      orderBy: { occurredAt: "desc" },
      take: 20,
    });
    const items: ActivityItem[] = rows.flatMap((r) => {
      const kind = ACTIVITY_KIND[r.action];
      const meta = r.metadata as { message?: unknown } | null;
      if (!kind || typeof meta?.message !== "string") return [];
      return [
        {
          id: r.id,
          at: r.occurredAt.toISOString(),
          kind,
          message: meta.message,
          solicitationId: r.entityId,
        },
      ];
    });
    res.json(items);
  }),
);

boardRouter.get(
  "/commodity-codes",
  route(async (_req, res) => {
    const rows = await prisma.commodityCode.findMany({
      orderBy: [{ scheme: "asc" }, { code: "asc" }],
    });
    res.json(
      rows.map((c) => ({ scheme: c.scheme, code: c.code, title: c.title })),
    );
  }),
);
