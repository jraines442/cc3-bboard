import type { BusinessClassification as ContractClassification } from "@cc3-bboard/contracts";
import {
  type BusinessClassification,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import {
  agencies,
  codes,
  commodityCodes,
  DAY,
  HOUR,
  seeds,
  type Seed,
} from "./demo-data";

/** Demo logins, all sharing SEED_DEMO_PASSWORD. Agency buyers follow `buyer@<agency id>.example`. */
export const DEMO_ACCOUNTS = {
  vendor: "vendor@bluewater.example",
  buyer: "buyer@harbor-point.example",
  admin: "admin@harbor-point.example",
} as const;

export const DEMO_VENDOR_ORG = "Bluewater Civil & Technology Group";

const classificationMap: Record<
  ContractClassification,
  BusinessClassification
> = {
  "Small Business": "SMALL_BUSINESS",
  MBE: "MBE",
  WBE: "WBE",
  SDVOSB: "SDVOSB",
  "Local Vendor": "LOCAL_VENDOR",
};

// Fictional vendor pool used for plan holders and sealed submissions.
const VENDOR_POOL = [
  "Cedar Line Constructors",
  "Northbank Engineering",
  "Granite Peak Civil",
  "Tidewater Systems",
  "Brightpath Networks",
  "Copperleaf Landscapes",
  "Harborline Electric",
  "Quarry Road Paving",
  "Silverpine Consulting",
  "Westfork Utilities Group",
  "Redwood Signal & Traffic",
  "Lumen Grid Solar",
  "Ironbridge Fleet Services",
  "Meadowlark Play Systems",
  "Keystone Facility Care",
  "Bayview IT Partners",
  "Foxglove Environmental",
  "Pioneer Pipe & Main",
  "Clearwater Survey Co.",
  "Summit Ridge Builders",
  "Driftwood Design Studio",
  "Atlas Radio Communications",
  "Evergreen Grounds Co.",
  "Basalt Concrete Works",
  "Juniper Data Services",
  "Starling Transit Supply",
  "Oakhaven Mechanical",
  "Riverbend Analytics",
  "Kestrel Security Group",
  "Highland HVAC Partners",
  "Larkspur Civil Design",
  "Mariner Fiber Co.",
  "Prairie Wind Energy",
  "Sequoia Asphalt",
  "Willow Creek Janitorial",
  "Boulder Point Contracting",
  "Halcyon Software Labs",
  "Northstar Charging",
  "Ember & Oak Architecture",
  "Fairweather Logistics",
  "Cobalt Shield Partners",
  "Sentinel Ridge Security",
  "Northgate Managed Services",
  "Bluewater Cyber Defense",
  "Cascade Asphalt & Grading",
  "Ironwood Paving Co.",
  "Summit Road Works",
];

/** Seed lookups must succeed; a miss means the dataset itself is inconsistent. */
function must<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(`Seed data is missing: ${label}`);
  return value;
}

const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

function documentsFor(seed: Seed) {
  const base: {
    name: string;
    contentType: string;
    sizeKb: number;
    addendum?: number;
  }[] = [
    {
      name: `${seed.number} Solicitation.pdf`,
      contentType: "application/pdf",
      sizeKb: 2_840,
    },
    {
      name: "Bid Form & Pricing Schedule.xlsx",
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      sizeKb: 96,
    },
    {
      name: "Sample Contract & Insurance Requirements.docx",
      contentType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeKb: 212,
    },
  ];
  if (seed.department === "Public Works" || seed.department === "Utilities") {
    base.push({
      name: "Plan Set (100% Design).dwg",
      contentType: "image/vnd.dwg",
      sizeKb: 48_300,
    });
  }
  (seed.addenda ?? []).forEach((_, index) =>
    base.push({
      name: `Addendum ${index + 1}.pdf`,
      contentType: "application/pdf",
      sizeKb: 340 + index * 57,
      addendum: index + 1,
    }),
  );
  return base;
}

export interface SeedOptions {
  /** Argon2 hash applied to every demo account. */
  passwordHash: string;
  /** Reference time for all offsets; defaults to now. */
  now?: number;
}

/**
 * Seeds an empty database. The audit log is append-only (enforced by a DB
 * trigger), so reseeding means `prisma migrate reset`, not deleting rows.
 */
export async function seedDemo(
  prisma: PrismaClient,
  { passwordHash, now = Date.now() }: SeedOptions,
) {
  const existing = await prisma.organization.count();
  if (existing > 0) {
    throw new Error(
      "Database already has data. Run `npm run db:reset` to drop, migrate and reseed.",
    );
  }
  const at = (offsetMs: number) => new Date(now + offsetMs);

  /* ---------- Commodity codes ---------- */
  const codeIds = new Map<string, string>();
  for (const c of commodityCodes) {
    const row = await prisma.commodityCode.create({
      data: { scheme: c.scheme, code: c.code, title: c.title },
    });
    codeIds.set(c.code, row.id);
  }

  /* ---------- Agencies and their staff ---------- */
  const agencyOrg = new Map<string, string>();
  const agencyBuyer = new Map<string, string>();
  for (const a of agencies) {
    const org = await prisma.organization.create({
      data: {
        type: "AGENCY",
        name: a.name,
        slug: a.id,
        city: a.city,
        region: a.region,
      },
    });
    agencyOrg.set(a.id, org.id);
    const buyer = await prisma.user.create({
      data: {
        email: `buyer@${a.id}.example`,
        name: `${a.city} Procurement Officer`,
        passwordHash,
        emailVerifiedAt: at(-90 * DAY),
        memberships: { create: { organizationId: org.id, role: "BUYER" } },
      },
    });
    agencyBuyer.set(a.id, buyer.id);
    if (a.id === "harbor-point") {
      await prisma.user.create({
        data: {
          email: DEMO_ACCOUNTS.admin,
          name: "Harbor Point Procurement Director",
          passwordHash,
          emailVerifiedAt: at(-90 * DAY),
          memberships: {
            create: { organizationId: org.id, role: "AGENCY_ADMIN" },
          },
        },
      });
    }
  }

  /* ---------- Vendors ---------- */
  const tabClassifications = new Map<string, ContractClassification[]>();
  for (const s of seeds)
    for (const row of s.tabulation ?? [])
      tabClassifications.set(row.vendor, row.classifications);

  const vendorOrg = new Map<string, { orgId: string; userId: string }>();
  const createVendor = async (
    name: string,
    email: string,
    classifications: BusinessClassification[],
    codeList: string[],
  ) => {
    const org = await prisma.organization.create({
      data: {
        type: "VENDOR",
        name,
        slug: slugify(name),
        classifications,
        commodityCodes: {
          create: codeList.map((code) => ({
            commodityCodeId: must(codeIds.get(code), code),
          })),
        },
      },
    });
    const user = await prisma.user.create({
      data: {
        email,
        name: `${name} Bid Desk`,
        passwordHash,
        emailVerifiedAt: at(-60 * DAY),
        memberships: { create: { organizationId: org.id, role: "VENDOR" } },
      },
    });
    vendorOrg.set(name, { orgId: org.id, userId: user.id });
  };

  await createVendor(
    DEMO_VENDOR_ORG,
    DEMO_ACCOUNTS.vendor,
    ["SMALL_BUSINESS", "LOCAL_VENDOR", "WBE"],
    [
      codes.network.code,
      codes.cyber.code,
      codes.paving.code,
      codes.engineering.code,
    ],
  );
  const allCodes = commodityCodes.map((c) => c.code);
  for (const [i, name] of VENDOR_POOL.entries()) {
    const classes = (
      tabClassifications.get(name) ?? (i % 3 === 0 ? ["Small Business"] : [])
    ).map((c) => classificationMap[c]);
    await createVendor(name, `bids@${slugify(name)}.example`, classes, [
      must(allCodes[i % allCodes.length], "code"),
      must(allCodes[(i * 7 + 3) % allCodes.length], "code"),
    ]);
  }
  const pool = VENDOR_POOL.map((name) => must(vendorOrg.get(name), name));
  const demoVendor = must(vendorOrg.get(DEMO_VENDOR_ORG), DEMO_VENDOR_ORG);

  /* ---------- Solicitations ---------- */
  const demoVendorBids = new Map<string, number>([
    ["sol-2026-041", -18 * HOUR],
    ["sol-2026-030", -3 * DAY],
  ]);
  const activity: Prisma.AuditLogCreateManyInput[] = [];

  for (const seed of seeds) {
    const agencyId = must(agencyOrg.get(seed.agency.id), seed.agency.id);
    const authorId = must(agencyBuyer.get(seed.agency.id), seed.agency.id);
    const publishedAt = at(-seed.publishedDaysAgo * DAY);
    const deadline = at(seed.deadlineInMs);
    const opened = seed.status === "PENDING_AWARD" || seed.status === "AWARDED";
    const openedAt = at(seed.deadlineInMs + 1 * DAY);
    const awardRow = seed.tabulation?.find((r) => r.awarded);

    const sol = await prisma.solicitation.create({
      data: {
        id: seed.id,
        agencyId,
        authorId,
        number: seed.number,
        title: seed.title,
        summary: seed.summary,
        description: seed.description,
        scope: seed.scope,
        type: seed.type,
        status: seed.status,
        department: seed.department,
        estimatedBudget: seed.budget,
        publishAt: publishedAt,
        publishedAt,
        questionDeadline: at(seed.deadlineInMs - 5 * DAY),
        submissionDeadline: deadline,
        preBidAt: seed.preBid ? at(seed.preBid.inMs) : null,
        preBidDetails: seed.preBid?.location ?? null,
        preBidMandatory: seed.preBid?.mandatory ?? false,
        awardedAt: awardRow ? at(seed.deadlineInMs + 14 * DAY) : null,
        awardAmount: awardRow?.amount ?? null,
        openedAt: opened ? openedAt : null,
        openedById: opened ? authorId : null,
        tabulationPublishedAt: opened && seed.tabulation ? openedAt : null,
        commodityCodes: {
          create: seed.codes.map((c) => ({
            commodityCodeId: must(codeIds.get(c.code), c.code),
          })),
        },
      },
    });

    // Addenda and their documents.
    const addendumIds: string[] = [];
    for (const [i, a] of (seed.addenda ?? []).entries()) {
      const row = await prisma.addendum.create({
        data: {
          solicitationId: sol.id,
          version: i + 1,
          title: `Addendum ${i + 1}`,
          body: a.summary,
          publishedAt: at(-a.daysAgo * DAY),
        },
      });
      addendumIds.push(row.id);
    }
    for (const doc of documentsFor(seed)) {
      await prisma.document.create({
        data: {
          solicitationId: sol.id,
          addendumId: doc.addendum ? addendumIds[doc.addendum - 1] : null,
          uploaderId: authorId,
          originalName: doc.name,
          objectKey: `demo/${sol.id}/${slugify(doc.name)}`,
          contentType: doc.contentType,
          sizeBytes: BigInt(doc.sizeKb * 1024),
          visibility: "PUBLIC",
        },
      });
    }

    // Plan holders: the first N vendors in a rotated pool, plus the demo vendor where relevant.
    const offset = seeds.indexOf(seed) * 5;
    const rotated = [
      ...pool.slice(offset % pool.length),
      ...pool.slice(0, offset % pool.length),
    ];
    const holders = new Set<string>();
    if (demoVendorBids.has(seed.id)) holders.add(demoVendor.orgId);
    for (const v of rotated) {
      if (holders.size >= seed.planHolders) break;
      holders.add(v.orgId);
    }

    // Sealed submissions: tabulation vendors first (they carry amounts), then pool vendors.
    const submitters: {
      orgId: string;
      userId: string;
      row?: (typeof seed.tabulation & object)[number];
    }[] = [];
    for (const row of seed.tabulation ?? [])
      submitters.push({ ...must(vendorOrg.get(row.vendor), row.vendor), row });
    if (demoVendorBids.has(seed.id)) submitters.push(demoVendor);
    for (const v of rotated) {
      if (submitters.length >= seed.submissions) break;
      if (!submitters.some((s) => s.orgId === v.orgId)) submitters.push(v);
    }
    for (const s of submitters) holders.add(s.orgId);

    await prisma.planHolder.createMany({
      data: [...holders].map((organizationId, i) => ({
        solicitationId: sol.id,
        organizationId,
        firstAccessAt: new Date(publishedAt.getTime() + (i + 1) * 3 * HOUR),
      })),
    });

    for (const [i, s] of submitters.entries()) {
      const isDemo = s.orgId === demoVendor.orgId;
      const submittedAt = isDemo
        ? at(must(demoVendorBids.get(seed.id), seed.id))
        : new Date(Math.min(deadline.getTime(), now) - (i + 1) * 9 * HOUR);
      await prisma.submission.create({
        data: {
          solicitationId: sol.id,
          vendorId: s.orgId,
          submitterId: s.userId,
          submittedAt,
          status: opened ? "OPENED" : "RECEIVED",
          openedAt: opened ? openedAt : null,
          bidAmount: opened ? (s.row?.amount ?? null) : null,
          responsive: opened && s.row ? s.row.compliant : null,
          awarded: s.row?.awarded ?? false,
        },
      });
    }

    // Published Q&A, asked by a pool vendor and anonymized on output.
    for (const [i, q] of (seed.questions ?? []).entries()) {
      await prisma.question.create({
        data: {
          solicitationId: sol.id,
          askerId: must(rotated[i], `asker ${i}`).userId,
          answererId: authorId,
          question: q.question,
          answer: q.answer,
          status: "PUBLISHED",
          submittedAt: at(-(seed.publishedDaysAgo - 1 - i) * DAY),
          answeredAt: at(-(seed.publishedDaysAgo - 2 - i) * DAY),
          publishedAt: at(-(seed.publishedDaysAgo - 2 - i) * DAY),
        },
      });
    }

    // Public activity, recorded the same way the live API records it.
    const base = {
      organizationId: agencyId,
      entityType: "Solicitation",
      entityId: sol.id,
    };
    activity.push({
      ...base,
      actorId: authorId,
      action: "solicitation.published",
      occurredAt: publishedAt,
      metadata: {
        public: true,
        message: `${seed.number} published: ${seed.title}`,
      },
    });
    for (const [i, a] of (seed.addenda ?? []).entries()) {
      activity.push({
        ...base,
        actorId: authorId,
        action: "addendum.published",
        occurredAt: at(-a.daysAgo * DAY),
        metadata: {
          public: true,
          message: `Addendum ${i + 1} issued for ${seed.number}`,
        },
      });
    }
    if (seed.status === "CLOSED") {
      activity.push({
        ...base,
        action: "solicitation.closed",
        occurredAt: deadline,
        metadata: {
          public: true,
          message: `Bids closed on ${seed.number}, awaiting official opening`,
        },
      });
    }
    if (awardRow) {
      activity.push({
        ...base,
        actorId: authorId,
        action: "award.published",
        occurredAt: at(seed.deadlineInMs + 14 * DAY),
        metadata: {
          public: true,
          message: `${seed.number} awarded to ${awardRow.vendor}`,
        },
      });
    }
  }

  // A couple of fresh events so the live feed has something recent.
  activity.push(
    {
      entityType: "Solicitation",
      entityId: "sol-2026-041",
      organizationId: demoVendor.orgId,
      actorId: demoVendor.userId,
      action: "submission.received",
      occurredAt: at(-7 * 60_000),
      metadata: {
        public: true,
        message: "Sealed bid received on HP-PW-2026-041",
      },
    },
    {
      entityType: "Solicitation",
      entityId: "sol-2026-063",
      organizationId: agencyOrg.get("ridgeview"),
      actorId: agencyBuyer.get("ridgeview"),
      action: "question.published",
      occurredAt: at(-42 * 60_000),
      metadata: {
        public: true,
        message: "Q&A answer published for RC-PR-2026-063",
      },
    },
  );
  await prisma.auditLog.createMany({ data: activity });

  return {
    agencies: agencies.length,
    vendors: VENDOR_POOL.length + 1,
    solicitations: seeds.length,
    auditEvents: activity.length,
  };
}
