import type {
  BusinessClassification as ClassificationLabel,
  SolicitationDetail,
  SolicitationStatus,
  SolicitationSummary,
  TimelineEvent,
} from "@cc3-bboard/contracts";
import type { BusinessClassification, Prisma } from "@prisma/client";

/* ---------- Business classifications ---------- */

const labelByEnum: Record<BusinessClassification, ClassificationLabel> = {
  SMALL_BUSINESS: "Small Business",
  MBE: "MBE",
  WBE: "WBE",
  SDVOSB: "SDVOSB",
  LOCAL_VENDOR: "Local Vendor",
};
const enumByLabel = Object.fromEntries(
  Object.entries(labelByEnum).map(([k, v]) => [v, k]),
) as Record<ClassificationLabel, BusinessClassification>;

export const classificationLabel = (c: BusinessClassification) =>
  labelByEnum[c];
export const classificationFromLabel = (c: ClassificationLabel) =>
  enumByLabel[c];

/* ---------- Query shapes ---------- */

/** Solicitations the public may see. Drafts never leave the agency workspace. */
export const PUBLIC_STATUSES = [
  "OPEN",
  "CLOSED",
  "PENDING_AWARD",
  "AWARDED",
  "CANCELED",
] as const;

export const summaryInclude = {
  agency: true,
  commodityCodes: { include: { commodityCode: true } },
  submissions: {
    where: { awarded: true },
    select: { vendor: { select: { name: true } } },
  },
  _count: {
    select: {
      planHolders: true,
      submissions: { where: { status: { not: "WITHDRAWN" } } },
      addenda: { where: { publishedAt: { not: null } } },
    },
  },
} satisfies Prisma.SolicitationInclude;

export const detailInclude = {
  ...summaryInclude,
  documents: { where: { visibility: "PUBLIC" }, orderBy: { createdAt: "asc" } },
  addenda: {
    where: { publishedAt: { not: null } },
    orderBy: { version: "asc" },
  },
  questions: {
    where: { status: "PUBLISHED" },
    orderBy: { publishedAt: "asc" },
  },
  submissions: {
    where: { status: { not: "WITHDRAWN" } },
    include: { vendor: { select: { name: true, classifications: true } } },
  },
} satisfies Prisma.SolicitationInclude;

type SummaryRow = Prisma.SolicitationGetPayload<{
  include: typeof summaryInclude;
}>;
type DetailRow = Prisma.SolicitationGetPayload<{
  include: typeof detailInclude;
}>;

/* ---------- Mapping ---------- */

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const num = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));

/** An OPEN solicitation past its deadline is closed, even before a job flips the row. */
export function effectiveStatus(
  status: SummaryRow["status"],
  deadline: Date | null,
  now = Date.now(),
): SolicitationStatus {
  if (status === "DRAFT") throw new Error("Drafts are not public");
  if (status === "OPEN" && deadline && deadline.getTime() <= now)
    return "CLOSED";
  return status;
}

export function toSummary(
  row: SummaryRow | DetailRow,
  now = Date.now(),
): SolicitationSummary {
  const awarded = row.submissions.find((s) =>
    "awarded" in s ? s.awarded : true,
  );
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    summary: row.summary,
    type: row.type,
    status: effectiveStatus(row.status, row.submissionDeadline, now),
    department: row.department ?? "General",
    agency: {
      id: row.agency.slug,
      name: row.agency.name,
      city: row.agency.city ?? "",
      region: row.agency.region ?? "",
    },
    commodityCodes: row.commodityCodes.map(({ commodityCode: c }) => ({
      scheme: c.scheme === "NAICS" ? "NAICS" : "NIGP",
      code: c.code,
      title: c.title,
    })),
    estimatedBudget: num(row.estimatedBudget),
    publishedAt: iso(row.publishedAt) ?? row.createdAt.toISOString(),
    questionDeadline: iso(row.questionDeadline),
    submissionDeadline:
      iso(row.submissionDeadline) ?? row.createdAt.toISOString(),
    planHolderCount: row._count.planHolders,
    sealedSubmissionCount: row._count.submissions,
    addendaCount: row._count.addenda,
    awardAmount: num(row.awardAmount),
    awardedVendor:
      row.awardAmount !== null ? (awarded?.vendor.name ?? null) : null,
  };
}

const docKind = (
  name: string,
): SolicitationDetail["documents"][number]["kind"] => {
  const ext = name.split(".").pop()?.toLowerCase();
  return ext === "xlsx" || ext === "docx" || ext === "dwg" ? ext : "pdf";
};

export function toDetail(row: DetailRow, now = Date.now()): SolicitationDetail {
  const summary = toSummary(row, now);
  const addendumVersion = new Map(row.addenda.map((a) => [a.id, a.version]));
  const opened = row.submissions.filter((s) => s.status === "OPENED");
  const openedAt =
    row.openedAt ??
    opened.reduce<Date | null>(
      (min, s) => (s.openedAt && (!min || s.openedAt < min) ? s.openedAt : min),
      null,
    );

  const timeline: TimelineEvent[] = [
    { at: summary.publishedAt, label: "Published", kind: "publish" },
    ...(row.preBidAt
      ? [
          {
            at: row.preBidAt.toISOString(),
            label: row.preBidMandatory
              ? "Mandatory pre-bid"
              : "Pre-bid conference",
            kind: "prebid" as const,
          },
        ]
      : []),
    ...row.addenda.map((a) => ({
      at: (a.publishedAt as Date).toISOString(),
      label: `Addendum ${a.version}`,
      kind: "addendum" as const,
    })),
    ...(summary.questionDeadline
      ? [
          {
            at: summary.questionDeadline,
            label: "Q&A cutoff",
            kind: "qa" as const,
          },
        ]
      : []),
    {
      at: summary.submissionDeadline,
      label: "Submission deadline",
      kind: "deadline",
    },
    ...(openedAt
      ? [
          {
            at: openedAt.toISOString(),
            label: "Official bid opening",
            kind: "opening" as const,
          },
        ]
      : []),
    ...(row.awardedAt
      ? [
          {
            at: row.awardedAt.toISOString(),
            label: "Award notice",
            kind: "award" as const,
          },
        ]
      : []),
  ];
  timeline.sort((a, b) => a.at.localeCompare(b.at));

  // Amounts exist only for opened bids, and go public only when the buyer publishes the tab.
  const tabulation =
    row.tabulationPublishedAt && opened.some((s) => s.bidAmount !== null)
      ? opened
          .filter((s) => s.bidAmount !== null)
          .map((s) => ({
            vendor: s.vendor.name,
            amount: Number(s.bidAmount),
            compliant: s.responsive ?? false,
            classifications: s.vendor.classifications.map(classificationLabel),
            awarded: s.awarded,
          }))
      : null;

  return {
    ...summary,
    awardedVendor: row.submissions.find((s) => s.awarded)?.vendor.name ?? null,
    description: row.description,
    scope: row.scope,
    preBid: row.preBidAt
      ? {
          at: row.preBidAt.toISOString(),
          location: row.preBidDetails ?? "See solicitation documents",
          mandatory: row.preBidMandatory,
        }
      : null,
    documents: row.documents.map((d) => ({
      id: d.id,
      name: d.originalName,
      kind: docKind(d.originalName),
      sizeKb: Math.round(Number(d.sizeBytes) / 1024),
      ...(d.addendumId ? { addendum: addendumVersion.get(d.addendumId) } : {}),
    })),
    addenda: row.addenda.map((a) => ({
      number: a.version,
      issuedAt: (a.publishedAt as Date).toISOString(),
      summary: a.body ?? a.title,
    })),
    // Askers are never exposed: answers go to every vendor at once.
    questions: row.questions.map((q) => ({
      id: q.id,
      askedAt: q.submittedAt.toISOString(),
      question: q.question,
      answer: q.answer ?? "",
      answeredAt: (
        q.answeredAt ??
        q.publishedAt ??
        q.submittedAt
      ).toISOString(),
    })),
    timeline,
    tabulation,
  };
}
