/**
 * Shared API contracts. Type-only: both apps `import type` from here so the
 * wire format has one source of truth and nothing ships at runtime.
 */

export type SolicitationType = "RFP" | "RFQ" | "ITB" | "RFI";

export type SolicitationStatus =
  "OPEN" | "CLOSED" | "PENDING_AWARD" | "AWARDED" | "CANCELED";

export type BusinessClassification =
  "Small Business" | "MBE" | "WBE" | "SDVOSB" | "Local Vendor";

export interface CommodityCode {
  scheme: "NIGP" | "NAICS";
  code: string;
  title: string;
}

export interface Agency {
  id: string;
  name: string;
  city: string;
  region: string;
}

export interface DocumentSummary {
  id: string;
  name: string;
  kind: "pdf" | "xlsx" | "docx" | "dwg";
  sizeKb: number;
  addendum?: number;
}

export interface Addendum {
  number: number;
  issuedAt: string;
  summary: string;
}

export interface PublishedQuestion {
  id: string;
  askedAt: string;
  question: string;
  answer: string;
  answeredAt: string;
}

export interface TimelineEvent {
  at: string;
  label: string;
  kind:
    "publish" | "prebid" | "addendum" | "qa" | "deadline" | "opening" | "award";
}

export interface BidTabulationRow {
  vendor: string;
  amount: number;
  compliant: boolean;
  classifications: BusinessClassification[];
  awarded: boolean;
}

export interface SolicitationSummary {
  id: string;
  number: string;
  title: string;
  summary: string;
  type: SolicitationType;
  status: SolicitationStatus;
  department: string;
  agency: Agency;
  commodityCodes: CommodityCode[];
  estimatedBudget: number | null;
  publishedAt: string;
  questionDeadline: string | null;
  submissionDeadline: string;
  planHolderCount: number;
  sealedSubmissionCount: number;
  addendaCount: number;
  awardAmount: number | null;
  awardedVendor: string | null;
}

export interface SolicitationDetail extends SolicitationSummary {
  description: string;
  scope: string[];
  preBid: { at: string; location: string; mandatory: boolean } | null;
  documents: DocumentSummary[];
  addenda: Addendum[];
  questions: PublishedQuestion[];
  timeline: TimelineEvent[];
  tabulation: BidTabulationRow[] | null;
}

export type SortKey = "deadline" | "newest" | "budget";

export interface SolicitationQuery {
  q?: string;
  status?: SolicitationStatus | "ACTIVE";
  type?: SolicitationType;
  department?: string;
  code?: string;
  sort?: SortKey;
}

export interface Facet {
  value: string;
  count: number;
}

export interface SolicitationListResponse {
  items: SolicitationSummary[];
  total: number;
  facets: {
    status: Facet[];
    type: Facet[];
    department: Facet[];
  };
}

export interface BoardStats {
  openCount: number;
  closingThisWeek: number;
  openValue: number;
  awardedYtdValue: number;
  registeredVendors: number;
  agencies: number;
}

export interface ActivityItem {
  id: string;
  at: string;
  kind: "published" | "addendum" | "qa" | "submission" | "opening" | "award";
  message: string;
  solicitationId: string;
}

export interface VendorProfile {
  id: string;
  name: string;
  classifications: BusinessClassification[];
  commodityCodes: CommodityCode[];
}

export interface VendorBid {
  solicitationId: string;
  submittedAt: string;
  receipt: string;
}

export interface VendorPortalResponse {
  vendor: VendorProfile;
  matches: SolicitationSummary[];
  bids: (VendorBid & { solicitation: SolicitationSummary })[];
}

/* ---------- Auth ---------- */

export type MembershipRole = "AGENCY_ADMIN" | "BUYER" | "VENDOR";

export interface AuthMembership {
  organizationId: string;
  organizationName: string;
  organizationType: "AGENCY" | "VENDOR";
  role: MembershipRole;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  memberships: AuthMembership[];
}

export interface MeResponse {
  user: AuthUser | null;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterVendorRequest {
  name: string;
  email: string;
  password: string;
  organizationName: string;
  classifications?: BusinessClassification[];
}

export interface ApiError {
  error: string;
  issues?: { path: (string | number)[]; message: string }[];
}

/* ---------- Following ---------- */

export interface FollowsResponse {
  solicitationIds: string[];
}

/* ---------- Agency (buyer) workflow ---------- */

export interface CreateSolicitationRequest {
  number: string;
  title: string;
  summary: string;
  description: string;
  scope: string[];
  type: SolicitationType;
  department: string;
  estimatedBudget: number | null;
  questionDeadline: string | null;
  submissionDeadline: string;
  commodityCodes: string[];
}

export interface AgencySolicitation {
  id: string;
  number: string;
  title: string;
  status: SolicitationStatus | "DRAFT";
  submissionDeadline: string | null;
  updatedAt: string;
  sealedCount: number;
  openedAt: string | null;
}

export interface PlanHolderAccessResponse {
  planHolderCount: number;
  /** Download URL when the file is in storage; null for records without a stored file. */
  url: string | null;
}

/* ---------- Sealed bids ---------- */

export interface ServerTime {
  epochMs: number;
}

export interface SealedFile {
  id: string;
  name: string;
  sizeBytes: number;
  /** SHA-256 of the file as the vendor uploaded it, hex. The receipt fingerprint. */
  sha256: string;
  sealedAt: string;
}

/** The signed-in vendor's own bid on one solicitation. */
export interface VendorBidState {
  status: "NONE" | "RECEIVED" | "WITHDRAWN" | "OPENED";
  receipt: string | null;
  submittedAt: string | null;
  files: SealedFile[];
  /** True while the deadline hasn't passed: files can be added, removed, or the bid withdrawn. */
  canModify: boolean;
  maxFiles: number;
  maxFileBytes: number;
}

export interface OpenedBid {
  submissionId: string;
  vendor: string;
  classifications: BusinessClassification[];
  receipt: string;
  submittedAt: string;
  files: SealedFile[];
  bidAmount: number | null;
  responsive: boolean | null;
}

export interface BidOpeningView {
  id: string;
  number: string;
  title: string;
  status: SolicitationStatus | "DRAFT";
  submissionDeadline: string | null;
  sealedCount: number;
  openedAt: string | null;
  openedBy: string | null;
  tabulationPublishedAt: string | null;
  /** Null until the official opening: before it, only the count is known. */
  bids: OpenedBid[] | null;
}

export interface TabulationRequest {
  entries: {
    submissionId: string;
    bidAmount: number | null;
    responsive: boolean;
  }[];
  publish: boolean;
}
