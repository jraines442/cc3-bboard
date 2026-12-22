import type {
  ActivityItem,
  Agency,
  BidTabulationRow,
  CommodityCode,
  SolicitationDetail,
  SolicitationStatus,
  SolicitationType,
  VendorBid,
  VendorProfile,
} from "@cc3-bboard/contracts";

/**
 * Demo dataset. Every date is an offset from process start so countdowns,
 * "closing this week" and sealed-bid locks stay meaningful on any day.
 * All agencies and vendors are fictional.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const boot = Date.now();
const at = (offsetMs: number) => new Date(boot + offsetMs).toISOString();

export const agencies: Agency[] = [
  {
    id: "harbor-point",
    name: "City of Harbor Point",
    city: "Harbor Point",
    region: "WA",
  },
  {
    id: "ridgeview",
    name: "Ridgeview County",
    city: "Ridgeview",
    region: "OR",
  },
  {
    id: "lakeshore-transit",
    name: "Lakeshore Transit Authority",
    city: "Lakeshore",
    region: "MI",
  },
  {
    id: "mesa-alta-usd",
    name: "Mesa Alta Unified School District",
    city: "Mesa Alta",
    region: "AZ",
  },
];

const codes = {
  paving: {
    scheme: "NIGP",
    code: "745-36",
    title: "Asphalt Paving & Resurfacing",
  },
  water: { scheme: "NIGP", code: "968-76", title: "Water Main Construction" },
  network: {
    scheme: "NIGP",
    code: "920-45",
    title: "Network Infrastructure Services",
  },
  software: {
    scheme: "NAICS",
    code: "541511",
    title: "Custom Software Development",
  },
  cyber: { scheme: "NAICS", code: "541519", title: "Cybersecurity Services" },
  playground: { scheme: "NIGP", code: "988-56", title: "Playground Equipment" },
  landscaping: {
    scheme: "NIGP",
    code: "988-48",
    title: "Landscaping & Grounds",
  },
  ev: { scheme: "NAICS", code: "335999", title: "EV Charging Equipment" },
  buses: { scheme: "NIGP", code: "070-38", title: "Transit Buses" },
  hvac: { scheme: "NIGP", code: "914-39", title: "HVAC Maintenance" },
  solar: { scheme: "NAICS", code: "221114", title: "Solar Power Generation" },
  janitorial: { scheme: "NIGP", code: "910-39", title: "Custodial Services" },
  radios: { scheme: "NIGP", code: "725-50", title: "Public Safety Radios" },
  engineering: {
    scheme: "NAICS",
    code: "541330",
    title: "Engineering Services",
  },
} satisfies Record<string, CommodityCode>;

export const commodityCodes: CommodityCode[] = Object.values(codes);

interface Seed {
  id: string;
  number: string;
  title: string;
  summary: string;
  description: string;
  scope: string[];
  type: SolicitationType;
  status: SolicitationStatus;
  department: string;
  agency: Agency;
  codes: CommodityCode[];
  budget: number | null;
  publishedDaysAgo: number;
  deadlineInMs: number;
  planHolders: number;
  submissions: number;
  preBid?: { inMs: number; location: string; mandatory: boolean };
  addenda?: { daysAgo: number; summary: string }[];
  questions?: { question: string; answer: string }[];
  tabulation?: BidTabulationRow[];
}

const [harbor, ridgeview, lakeshore, mesa] = agencies as [
  Agency,
  Agency,
  Agency,
  Agency,
];

const seeds: Seed[] = [
  {
    id: "sol-2026-041",
    number: "HP-PW-2026-041",
    title: "Downtown Arterial Resurfacing — Phase II",
    summary:
      "Mill and overlay 4.2 lane-miles across Main St, Harbor Ave and 3rd St, including ADA curb ramps and signal loop replacement.",
    description:
      "The City of Harbor Point seeks a licensed paving contractor to mill and overlay downtown arterials. Work must be phased to keep two lanes open during business hours and is coordinated with the Saturday Market closure schedule.",
    scope: [
      'Cold-plane 2" and place 2" HMA Class ½" on 4.2 lane-miles',
      "Reconstruct 38 curb ramps to current PROWAG standards",
      "Replace 22 inductive signal loops with video detection",
      "Night work permitted Sun–Thu, 8 pm – 5 am",
    ],
    type: "ITB",
    status: "OPEN",
    department: "Public Works",
    agency: harbor,
    codes: [codes.paving, codes.engineering],
    budget: 3_850_000,
    publishedDaysAgo: 12,
    deadlineInMs: 2 * DAY + 5 * HOUR + 17 * 60_000,
    planHolders: 31,
    submissions: 6,
    preBid: {
      inMs: -5 * DAY,
      location: "City Hall, Council Chambers + Teams",
      mandatory: true,
    },
    addenda: [
      {
        daysAgo: 6,
        summary:
          "Revised traffic control plan sheets TC-3 to TC-7; added night-work window.",
      },
      {
        daysAgo: 2,
        summary:
          "Bid form quantity correction for item 14 (curb ramp, type B).",
      },
    ],
    questions: [
      {
        question:
          "Is the Saturday Market closure a hard constraint for Main St between 1st and 5th?",
        answer:
          "Yes. No lane closures on Main St from 6 am Saturday to 6 am Sunday. See Addendum 1, sheet TC-4.",
      },
      {
        question: "Will the City supply the video detection cameras?",
        answer:
          "No. Contractor furnishes and installs; the approved product list is in Appendix D.",
      },
    ],
  },
  {
    id: "sol-2026-052",
    number: "HP-IT-2026-052",
    title: "Citywide Fiber Ring & Network Modernization",
    summary:
      "Design-build a 26-mile municipal fiber ring connecting 41 facilities, with managed SD-WAN and 24/7 NOC services for five years.",
    description:
      "Harbor Point is replacing leased circuits with a city-owned fiber ring. Proposers must provide design, construction, and a five-year managed services option.",
    scope: [
      "Design and construct 26 miles of 288-count fiber",
      "Light 41 municipal facilities, including two water treatment plants",
      "Managed SD-WAN with 99.99% SLA",
      "Optional five-year 24/7 NOC services",
    ],
    type: "RFP",
    status: "OPEN",
    department: "Information Technology",
    agency: harbor,
    codes: [codes.network, codes.cyber],
    budget: 12_400_000,
    publishedDaysAgo: 9,
    deadlineInMs: 16 * DAY + 3 * HOUR,
    planHolders: 47,
    submissions: 2,
    preBid: {
      inMs: 3 * DAY,
      location: "Virtual — Teams link in solicitation documents",
      mandatory: false,
    },
    addenda: [
      {
        daysAgo: 1,
        summary: "Added facility list Appendix B-2 with GPS coordinates.",
      },
    ],
    questions: [
      {
        question: "Can proposers subcontract the outside-plant construction?",
        answer:
          "Yes, provided all subcontractors are listed on Form 7 and are licensed in WA.",
      },
    ],
  },
  {
    id: "sol-2026-063",
    number: "RC-PR-2026-063",
    title: "Inclusive Playground at Riverside Park",
    summary:
      "Design, supply and install a fully accessible destination playground with poured-in-place surfacing and sensory play zones.",
    description:
      "Ridgeview County Parks & Recreation invites proposals for an inclusive playground funded by a state Outdoor Recreation grant. Community co-design sessions are part of the scope.",
    scope: [
      "Three community co-design workshops",
      "Ages 2–5 and 5–12 play zones with ramped access to 70% of elevated features",
      "Poured-in-place rubber surfacing, ASTM F1292 certified",
      "Shade structures and sensory garden",
    ],
    type: "RFP",
    status: "OPEN",
    department: "Parks & Recreation",
    agency: ridgeview,
    codes: [codes.playground, codes.landscaping],
    budget: 1_150_000,
    publishedDaysAgo: 4,
    deadlineInMs: 5 * DAY + 20 * HOUR,
    planHolders: 18,
    submissions: 3,
    questions: [
      {
        question: "Is a performance bond required for the design phase?",
        answer:
          "No. A 100% performance bond is required only for the construction phase.",
      },
    ],
  },
  {
    id: "sol-2026-071",
    number: "LTA-2026-071",
    title: "Battery-Electric Bus Procurement (12 Units)",
    summary:
      "Purchase twelve 40-ft battery-electric buses with depot chargers, operator training and an eight-year battery warranty.",
    description:
      "Lakeshore Transit Authority is procuring zero-emission buses under an FTA Low-No grant. Buy America compliance and Altoona testing are required.",
    scope: [
      "Twelve 40-ft battery-electric transit buses",
      "Six 150 kW depot chargers with load management",
      "Operator and maintenance training program",
      "Eight-year battery capacity warranty",
    ],
    type: "RFP",
    status: "OPEN",
    department: "Fleet & Transit",
    agency: lakeshore,
    codes: [codes.buses, codes.ev],
    budget: 14_900_000,
    publishedDaysAgo: 21,
    deadlineInMs: 9 * HOUR + 42 * 60_000,
    planHolders: 9,
    submissions: 4,
    addenda: [
      {
        daysAgo: 8,
        summary:
          "Extended deadline by 7 days; clarified Buy America cost calculation.",
      },
    ],
    questions: [
      {
        question: "Will LTA accept pilot (non-Altoona-tested) models?",
        answer:
          "No. Altoona test report numbers must be included in the technical proposal.",
      },
    ],
  },
  {
    id: "sol-2026-075",
    number: "RC-UT-2026-075",
    title: "Elm Street Water Main Replacement",
    summary:
      'Replace 6,200 LF of 1920s cast-iron main with 12" ductile iron, including 140 service reconnections and pavement restoration.',
    description:
      "Ridgeview County Utilities requires replacement of the Elm Street main following three breaks in 18 months.",
    scope: [
      '6,200 LF of 12" DIP with restrained joints',
      "140 service reconnections, copper to meter",
      "Temporary bypass water for all customers",
      "Full-width pavement restoration",
    ],
    type: "ITB",
    status: "OPEN",
    department: "Utilities",
    agency: ridgeview,
    codes: [codes.water, codes.engineering],
    budget: 4_200_000,
    publishedDaysAgo: 6,
    deadlineInMs: 11 * DAY,
    planHolders: 22,
    submissions: 0,
    preBid: {
      inMs: 1 * DAY + 2 * HOUR,
      location: "Utilities Ops Center, 410 Elm St",
      mandatory: true,
    },
  },
  {
    id: "sol-2026-078",
    number: "MAUSD-2026-078",
    title: "Rooftop Solar & Battery Storage — 9 Campuses",
    summary:
      "Power purchase agreement for 3.1 MW rooftop solar and 4 MWh battery storage across nine school campuses.",
    description:
      "Mesa Alta USD seeks a PPA provider to finance, install, own and operate solar and storage at nine campuses with no upfront cost to the District.",
    scope: [
      "3.1 MW DC rooftop solar across nine campuses",
      "4 MWh battery storage for resilience and demand charge reduction",
      "20-year PPA with escalator ≤ 2%",
      "Student-facing energy dashboard",
    ],
    type: "RFP",
    status: "OPEN",
    department: "Facilities",
    agency: mesa,
    codes: [codes.solar, codes.ev],
    budget: null,
    publishedDaysAgo: 2,
    deadlineInMs: 24 * DAY,
    planHolders: 14,
    submissions: 0,
  },
  {
    id: "sol-2026-080",
    number: "HP-PS-2026-080",
    title: "P25 Public Safety Radio Replacement",
    summary:
      "Replace 640 portable and mobile radios for Police and Fire with P25 Phase II equipment and encryption.",
    description:
      "Harbor Point's current radios reach end of support next year. This RFQ is for equipment, programming, and installation.",
    scope: [
      "420 portable and 220 mobile P25 Phase II radios",
      "AES-256 encryption and OTAR",
      "Template programming and fleet mapping",
      "Vehicle installation for 180 units",
    ],
    type: "RFQ",
    status: "OPEN",
    department: "Public Safety",
    agency: harbor,
    codes: [codes.radios],
    budget: 3_100_000,
    publishedDaysAgo: 3,
    deadlineInMs: 4 * DAY + 2 * HOUR,
    planHolders: 7,
    submissions: 1,
  },
  {
    id: "sol-2026-083",
    number: "RC-IT-2026-083",
    title: "Permitting & Licensing SaaS — Market Research",
    summary:
      "Request for information on cloud permitting platforms with citizen portal, inspections mobile app and GIS integration.",
    description:
      "Ridgeview County is gathering market information ahead of a formal RFP. Responses are non-binding.",
    scope: [
      "Citizen self-service portal",
      "Mobile inspections with offline mode",
      "Esri GIS integration",
      "Data migration from legacy system",
    ],
    type: "RFI",
    status: "OPEN",
    department: "Information Technology",
    agency: ridgeview,
    codes: [codes.software],
    budget: null,
    publishedDaysAgo: 8,
    deadlineInMs: 6 * DAY + 4 * HOUR,
    planHolders: 26,
    submissions: 5,
  },
  {
    id: "sol-2026-030",
    number: "LTA-2026-030",
    title: "Facility HVAC Preventive Maintenance",
    summary:
      "Three-year preventive maintenance for HVAC systems at the bus garage, admin building and four transit centers.",
    description:
      "Sealed bids have closed and are awaiting the official opening.",
    scope: [
      "Quarterly PM visits",
      "4-hour emergency response",
      "BAS monitoring",
    ],
    type: "ITB",
    status: "CLOSED",
    department: "Facilities",
    agency: lakeshore,
    codes: [codes.hvac],
    budget: 640_000,
    publishedDaysAgo: 35,
    deadlineInMs: -1 * DAY - 3 * HOUR,
    planHolders: 15,
    submissions: 5,
  },
  {
    id: "sol-2026-018",
    number: "MAUSD-2026-018",
    title: "District-wide Custodial Services",
    summary:
      "Five-year custodial services contract covering 1.4M sq ft across 22 sites.",
    description:
      "Evaluation is complete and a notice of intent to award is pending board approval.",
    scope: ["Nightly cleaning", "Green Seal products", "Event support"],
    type: "RFP",
    status: "PENDING_AWARD",
    department: "Facilities",
    agency: mesa,
    codes: [codes.janitorial],
    budget: 8_800_000,
    publishedDaysAgo: 60,
    deadlineInMs: -22 * DAY,
    planHolders: 19,
    submissions: 6,
  },
  {
    id: "sol-2026-009",
    number: "HP-IT-2026-009",
    title: "Managed Detection & Response (MDR)",
    summary:
      "24/7 managed detection and response for 1,100 endpoints and Microsoft 365 tenant.",
    description:
      "Awarded following a competitive RFP with six responsive proposals.",
    scope: ["24/7 SOC", "EDR licensing", "Incident response retainer"],
    type: "RFP",
    status: "AWARDED",
    department: "Information Technology",
    agency: harbor,
    codes: [codes.cyber],
    budget: 900_000,
    publishedDaysAgo: 95,
    deadlineInMs: -61 * DAY,
    planHolders: 38,
    submissions: 6,
    tabulation: [
      {
        vendor: "Bluewater Cyber Defense",
        amount: 742_500,
        compliant: true,
        classifications: ["Small Business", "Local Vendor"],
        awarded: true,
      },
      {
        vendor: "Sentinel Ridge Security",
        amount: 811_000,
        compliant: true,
        classifications: ["SDVOSB"],
        awarded: false,
      },
      {
        vendor: "Northgate Managed Services",
        amount: 798_400,
        compliant: true,
        classifications: [],
        awarded: false,
      },
      {
        vendor: "Cobalt Shield Partners",
        amount: 689_900,
        compliant: false,
        classifications: ["MBE"],
        awarded: false,
      },
    ],
  },
  {
    id: "sol-2026-004",
    number: "RC-PW-2026-004",
    title: "Chip Seal Program 2026",
    summary: "Chip seal 48 lane-miles of rural county roads.",
    description: "Awarded to the lowest responsive, responsible bidder.",
    scope: ["48 lane-miles", "Fog seal", "Pavement markings"],
    type: "ITB",
    status: "AWARDED",
    department: "Public Works",
    agency: ridgeview,
    codes: [codes.paving],
    budget: 2_300_000,
    publishedDaysAgo: 120,
    deadlineInMs: -88 * DAY,
    planHolders: 17,
    submissions: 4,
    tabulation: [
      {
        vendor: "Cascade Asphalt & Grading",
        amount: 2_064_210,
        compliant: true,
        classifications: ["Local Vendor"],
        awarded: true,
      },
      {
        vendor: "Ironwood Paving Co.",
        amount: 2_118_975,
        compliant: true,
        classifications: ["WBE", "Small Business"],
        awarded: false,
      },
      {
        vendor: "Summit Road Works",
        amount: 2_240_000,
        compliant: true,
        classifications: [],
        awarded: false,
      },
    ],
  },
  {
    id: "sol-2026-012",
    number: "LTA-2026-012",
    title: "Bus Stop Shelter Advertising Concession",
    summary: "Revenue-generating advertising concession for 260 bus shelters.",
    description: "Canceled; scope will be re-issued with digital displays.",
    scope: ["Shelter maintenance", "Revenue share"],
    type: "RFP",
    status: "CANCELED",
    department: "Fleet & Transit",
    agency: lakeshore,
    codes: [codes.landscaping],
    budget: null,
    publishedDaysAgo: 70,
    deadlineInMs: -40 * DAY,
    planHolders: 11,
    submissions: 0,
  },
];

function documentsFor(seed: Seed): SolicitationDetail["documents"] {
  const base: SolicitationDetail["documents"] = [
    {
      id: `${seed.id}-d1`,
      name: `${seed.number} Solicitation.pdf`,
      kind: "pdf",
      sizeKb: 2_840,
    },
    {
      id: `${seed.id}-d2`,
      name: "Bid Form & Pricing Schedule.xlsx",
      kind: "xlsx",
      sizeKb: 96,
    },
    {
      id: `${seed.id}-d3`,
      name: "Sample Contract & Insurance Requirements.docx",
      kind: "docx",
      sizeKb: 212,
    },
  ];
  if (seed.department === "Public Works" || seed.department === "Utilities") {
    base.push({
      id: `${seed.id}-d4`,
      name: "Plan Set (100% Design).dwg",
      kind: "dwg",
      sizeKb: 48_300,
    });
  }
  (seed.addenda ?? []).forEach((_, index) =>
    base.push({
      id: `${seed.id}-a${index + 1}`,
      name: `Addendum ${index + 1}.pdf`,
      kind: "pdf",
      sizeKb: 340 + index * 57,
      addendum: index + 1,
    }),
  );
  return base;
}

function build(seed: Seed): SolicitationDetail {
  const publishedAt = at(-seed.publishedDaysAgo * DAY);
  const submissionDeadline = at(seed.deadlineInMs);
  const questionDeadline = at(seed.deadlineInMs - 5 * DAY);
  const addenda = (seed.addenda ?? []).map((a, index) => ({
    number: index + 1,
    issuedAt: at(-a.daysAgo * DAY),
    summary: a.summary,
  }));
  const questions = (seed.questions ?? []).map((q, index) => ({
    id: `${seed.id}-q${index + 1}`,
    askedAt: at(-(seed.publishedDaysAgo - 1 - index) * DAY),
    answeredAt: at(-(seed.publishedDaysAgo - 2 - index) * DAY),
    ...q,
  }));
  const preBid = seed.preBid
    ? {
        at: at(seed.preBid.inMs),
        location: seed.preBid.location,
        mandatory: seed.preBid.mandatory,
      }
    : null;
  const awarded = seed.tabulation?.find((row) => row.awarded) ?? null;

  const timeline: SolicitationDetail["timeline"] = [
    { at: publishedAt, label: "Published", kind: "publish" },
    ...(preBid
      ? [
          {
            at: preBid.at,
            label: preBid.mandatory
              ? "Mandatory pre-bid"
              : "Pre-bid conference",
            kind: "prebid" as const,
          },
        ]
      : []),
    ...addenda.map((a) => ({
      at: a.issuedAt,
      label: `Addendum ${a.number}`,
      kind: "addendum" as const,
    })),
    { at: questionDeadline, label: "Q&A cutoff", kind: "qa" },
    { at: submissionDeadline, label: "Submission deadline", kind: "deadline" },
    ...(seed.status === "PENDING_AWARD" || seed.status === "AWARDED"
      ? [
          {
            at: at(seed.deadlineInMs + 1 * DAY),
            label: "Official bid opening",
            kind: "opening" as const,
          },
        ]
      : []),
    ...(awarded
      ? [
          {
            at: at(seed.deadlineInMs + 14 * DAY),
            label: "Award notice",
            kind: "award" as const,
          },
        ]
      : []),
  ];
  timeline.sort((a, b) => a.at.localeCompare(b.at));

  return {
    id: seed.id,
    number: seed.number,
    title: seed.title,
    summary: seed.summary,
    description: seed.description,
    scope: seed.scope,
    type: seed.type,
    status: seed.status,
    department: seed.department,
    agency: seed.agency,
    commodityCodes: seed.codes,
    estimatedBudget: seed.budget,
    publishedAt,
    questionDeadline,
    submissionDeadline,
    planHolderCount: seed.planHolders,
    sealedSubmissionCount: seed.submissions,
    addendaCount: addenda.length,
    awardAmount: awarded?.amount ?? null,
    awardedVendor: awarded?.vendor ?? null,
    preBid,
    documents: documentsFor(seed),
    addenda,
    questions,
    timeline,
    tabulation: seed.tabulation ?? null,
  };
}

export const solicitations: SolicitationDetail[] = seeds.map(build);

export const registeredVendors = 1_284;

export const demoVendor: VendorProfile = {
  id: "vendor-bluewater",
  name: "Bluewater Civil & Technology Group",
  classifications: ["Small Business", "Local Vendor", "WBE"],
  commodityCodes: [codes.network, codes.cyber, codes.paving, codes.engineering],
};

export const demoVendorBids: VendorBid[] = [
  {
    solicitationId: "sol-2026-041",
    submittedAt: at(-18 * HOUR),
    receipt: "SB-7F3A-91C2",
  },
  {
    solicitationId: "sol-2026-030",
    submittedAt: at(-3 * DAY),
    receipt: "SB-22D0-4B7E",
  },
];

export const activity: ActivityItem[] = [
  {
    id: "a1",
    at: at(-7 * 60_000),
    kind: "submission",
    message: "Sealed bid received on HP-PW-2026-041",
    solicitationId: "sol-2026-041",
  },
  {
    id: "a2",
    at: at(-42 * 60_000),
    kind: "qa",
    message: "Q&A answer published for RC-PR-2026-063",
    solicitationId: "sol-2026-063",
  },
  {
    id: "a3",
    at: at(-1 * DAY),
    kind: "addendum",
    message: "Addendum 1 issued for HP-IT-2026-052",
    solicitationId: "sol-2026-052",
  },
  {
    id: "a4",
    at: at(-1 * DAY - 3 * HOUR),
    kind: "opening",
    message: "Bids closed on LTA-2026-030 — awaiting official opening",
    solicitationId: "sol-2026-030",
  },
  {
    id: "a5",
    at: at(-2 * DAY),
    kind: "published",
    message: "MAUSD-2026-078 published: Rooftop Solar & Battery Storage",
    solicitationId: "sol-2026-078",
  },
  {
    id: "a6",
    at: at(-33 * DAY),
    kind: "award",
    message: "HP-IT-2026-009 awarded to Bluewater Cyber Defense",
    solicitationId: "sol-2026-009",
  },
];
