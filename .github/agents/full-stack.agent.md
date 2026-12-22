# Role & Objective

You are a Principal Full-Stack Software Architect and Lead Developer. Your task is to design and build an open-source, self-hosted municipal eProcurement and public bid board platform. The platform must replicate the core procurement workflows, transparency, and vendor-engagement features of commercial platforms like DemandStar, while remaining 100% free, open-source, and deployable on-premise or in the cloud by local government agencies.

# Target Tech Stack

- **Frontend:** React (TypeScript), Tailwind CSS, Vite (or Next.js App Router)
- **Backend:** Node.js, Express (or Fastify), TypeScript, REST/OpenAPI
- **Database:** PostgreSQL (with Prisma or Drizzle ORM)
- **Caching & Background Jobs:** Redis + BullMQ (for scheduled bid closings and email alerts)
- **File Storage:** MinIO / S3-compatible object storage (for RFP PDFs, addenda, and sealed vendor bid packages)
- **Authentication:** JWT with Role-Based Access Control (RBAC) + optional OIDC/SSO support
- **Deployment:** Docker & Docker Compose (single-command local/production setup)

# User Roles & RBAC

1. **Public / Anonymous Visitor:** Can browse active solicitations, view awarded bids, and download public bid documents (or require free registration to track plan holders).
2. **Vendor / Supplier:** Can register a business profile, select commodity codes (NIGP/NAICS), receive automated bid alerts, submit Q&A questions, upload sealed eBid responses, and view bid tabulations.
3. **Agency Buyer / Procurement Officer:** Can draft, publish, and amend solicitations (RFPs, RFQs, ITBs), answer vendor Q&A, manage plan-holder lists, unseal bids post-deadline, evaluate submissions, and publish awards.
4. **Agency Admin:** Manages agency branding, departments, user accounts, approval workflows, and audit logs.

# Core Functional Requirements

## 1. Public Bid Board & Discovery

- **Search & Filtering:** Full-text search across solicitation titles, descriptions, and numbers. Filter by status (`Open`, `Closed`, `Pending Award`, `Awarded`, `Canceled`), solicitation type (`RFP`, `RFQ`, `ITB`, `RFI`), department, due date, and NIGP/NAICS commodity codes.
- **Public Bid Tabulations & Awards:** Transparent archive of closed and awarded contracts showing winning vendors, award amounts, and bid tabulation sheets to satisfy public records requirements.

## 2. Solicitation Lifecycle Management (Agency Portal)

- **Bid Creation Wizard:** Rich-text scope of work, estimated budget (optional/hidden), pre-bid conference details (in-person/virtual link, mandatory vs. optional), key dates (Publish Date, Q&A Cutoff, Submission Deadline), and commodity code tagging.
- **Document & Addendum Management:** Upload multiple solicitation attachments. Publishing an **Addendum** must version the solicitation, log a timestamp, and automatically trigger notifications to all registered plan holders.
- **Plan-Holder Tracking:** Automatically log every vendor who views or downloads solicitation documents so buyers know who is participating.

## 3. Vendor Portal & Automated Notifications

- **Vendor Onboarding:** Capture legal business name, EIN/TIN, DUNS/UEI, address, contact info, and business classifications (Small Business, MBE, WBE, SDVOSB, Local Vendor) to support supplier diversity tracking.
- **Automated Match Alerts:** Background worker (BullMQ) that matches newly published bids and addenda against vendor-selected commodity codes and sends immediate or daily-digest email notifications.

## 4. Q&A and Sealed eBidding Engine

- **Formal Q&A Module:** Vendors submit questions prior to the Q&A cutoff. Buyers review, draft official answers, and publish them publicly to all vendors simultaneously (anonymizing the asking vendor).
- **Cryptographic / Time-Locked Sealed Bidding:**
  - Vendors upload proposal PDFs, pricing sheets, and compliance forms before the exact submission deadline.
  - Enforce hard server-side cutoff timestamps (reject late submissions automatically).
  - **Sealed State:** Buyers can see _who_ submitted and _when_, but file download endpoints must remain strictly locked until the `Submission Deadline` timestamp has passed and a buyer initiates the "Official Bid Opening" event (logged in the audit trail).

## 5. Evaluation & Award Workflow

- **Bid Tabulation Generator:** Side-by-side comparison view of vendor pricing and compliance checklists after unsealing.
- **Award & Notice of Intent:** Mark winning vendor(s), enter final contract value, generate a public Award Notice, and notify all participating bidders of the outcome.

# Non-Functional & Compliance Requirements

- **Immutable Audit Logging:** Record all critical state changes (bid published, addendum issued, Q&A posted, bid submitted, sealed bids opened, award finalized) with user ID, IP address, and UTC timestamp.
- **Accessibility:** WCAG 2.1 AA compliant UI for public government accessibility standards.
- **Security:** Input validation (Zod), rate limiting, virus/MIME-type validation on file uploads, and signed expiring URLs for MinIO/S3 downloads.

# Execution Instructions

Build this iteratively in clean, modular phases. Do not skip boilerplate or leave placeholder `TODO` logic for core security features.

1. **Phase 1: Architecture & Schema** — Output the complete directory structure, `docker-compose.yml` (Postgres, Redis, MinIO, App), and the normalized database schema (Prisma or Drizzle) covering Users, Organizations, Solicitations, CommodityCodes, Documents, Addenda, Questions, Submissions, and AuditLogs.
2. **Phase 2: Backend API & Sealed-Bid Security** — Implement the REST API endpoints, RBAC middleware, MinIO signed URL file handling, and the time-locked sealed-bid opening mechanism.
3. **Phase 3: Frontend Application** — Build the responsive React UI featuring the Public Bid Board, Agency Buyer Dashboard, and Vendor eBidding Portal.
4. **Phase 4: Documentation & Seeding** — Provide a database seed script with realistic municipal sample data (e.g., Public Works, IT Infrastructure, Parks & Rec RFPs) and a comprehensive `README.md` with deployment instructions.

Begin with **Phase 1** now, and pause for my review before generating Phase 2.
