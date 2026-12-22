import type {
  BoardStats,
  Facet,
  SolicitationDetail,
  SolicitationListResponse,
  SolicitationSummary,
  VendorPortalResponse,
} from "@cc3-bboard/contracts";
import { Router } from "express";
import { z } from "zod";
import {
  activity,
  agencies,
  commodityCodes,
  demoVendor,
  demoVendorBids,
  registeredVendors,
  solicitations,
} from "../demo/seed.js";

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

function toSummary(detail: SolicitationDetail): SolicitationSummary {
  const {
    description: _description,
    scope: _scope,
    preBid: _preBid,
    documents: _documents,
    addenda: _addenda,
    questions: _questions,
    timeline: _timeline,
    tabulation: _tabulation,
    ...summary
  } = detail;
  return summary;
}

function matchesText(item: SolicitationDetail, q: string): boolean {
  const haystack = [
    item.title,
    item.number,
    item.summary,
    item.department,
    item.agency.name,
    ...item.commodityCodes.flatMap((c) => [c.code, c.title]),
  ]
    .join(" ")
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((term) => haystack.includes(term));
}

function facet(
  items: SolicitationDetail[],
  key: (s: SolicitationDetail) => string,
): Facet[] {
  const counts = new Map<string, number>();
  for (const item of items)
    counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count);
}

const isActive = (s: SolicitationSummary) => s.status === "OPEN";

export const boardRouter = Router();

boardRouter.get("/solicitations", (request, response) => {
  const parsed = listQuery.safeParse(request.query);
  if (!parsed.success) {
    response
      .status(400)
      .json({ error: "Invalid query", issues: parsed.error.issues });
    return;
  }
  const { q, status, type, department, code, sort } = parsed.data;

  // Facets reflect the text search only, so chip counts stay stable while filtering.
  const searched = q
    ? solicitations.filter((s) => matchesText(s, q))
    : solicitations;
  const filtered = searched.filter(
    (s) =>
      (!status || (status === "ACTIVE" ? isActive(s) : s.status === status)) &&
      (!type || s.type === type) &&
      (!department || s.department === department) &&
      (!code || s.commodityCodes.some((c) => c.code === code)),
  );

  const sorted = [...filtered].sort((a, b) => {
    if (sort === "newest") return b.publishedAt.localeCompare(a.publishedAt);
    if (sort === "budget")
      return (b.estimatedBudget ?? 0) - (a.estimatedBudget ?? 0);
    // Deadline: open bids soonest first, then everything else most recent first.
    if (isActive(a) !== isActive(b)) return isActive(a) ? -1 : 1;
    return isActive(a)
      ? a.submissionDeadline.localeCompare(b.submissionDeadline)
      : b.submissionDeadline.localeCompare(a.submissionDeadline);
  });

  const body: SolicitationListResponse = {
    items: sorted.map(toSummary),
    total: sorted.length,
    facets: {
      status: facet(searched, (s) => s.status),
      type: facet(searched, (s) => s.type),
      department: facet(searched, (s) => s.department),
    },
  };
  response.json(body);
});

boardRouter.get("/solicitations/:id", (request, response) => {
  const item = solicitations.find((s) => s.id === request.params.id);
  if (!item) {
    response.status(404).json({ error: "Solicitation not found" });
    return;
  }
  response.json(item);
});

boardRouter.get("/stats", (_request, response) => {
  const now = Date.now();
  const open = solicitations.filter(isActive);
  const body: BoardStats = {
    openCount: open.length,
    closingThisWeek: open.filter(
      (s) => Date.parse(s.submissionDeadline) - now < WEEK_MS,
    ).length,
    openValue: open.reduce((sum, s) => sum + (s.estimatedBudget ?? 0), 0),
    awardedYtdValue: solicitations.reduce(
      (sum, s) => sum + (s.awardAmount ?? 0),
      0,
    ),
    registeredVendors,
    agencies: agencies.length,
  };
  response.json(body);
});

boardRouter.get("/activity", (_request, response) => {
  response.json(activity);
});

boardRouter.get("/commodity-codes", (_request, response) => {
  response.json(commodityCodes);
});

boardRouter.get("/vendor/portal", (_request, response) => {
  const vendorCodes = new Set(demoVendor.commodityCodes.map((c) => c.code));
  const body: VendorPortalResponse = {
    vendor: demoVendor,
    matches: solicitations
      .filter(
        (s) =>
          isActive(s) && s.commodityCodes.some((c) => vendorCodes.has(c.code)),
      )
      .map(toSummary),
    bids: demoVendorBids.flatMap((bid) => {
      const solicitation = solicitations.find(
        (s) => s.id === bid.solicitationId,
      );
      return solicitation
        ? [{ ...bid, solicitation: toSummary(solicitation) }]
        : [];
    }),
  };
  response.json(body);
});
