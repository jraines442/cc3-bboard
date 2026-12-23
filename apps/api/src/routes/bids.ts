import { randomUUID } from "node:crypto";
import type { VendorBidState } from "@cc3-bboard/contracts";
import type { Solicitation } from "@prisma/client";
import { Router, type Request } from "express";
import { z } from "zod";
import { recordAudit } from "../audit.js";
import {
  currentMembership,
  currentUser,
  requireRole,
} from "../auth/sessions.js";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError, notFound, params, parse, route } from "../http.js";
import { PUBLIC_STATUSES } from "../mappers.js";
import {
  cleanFileName,
  discard,
  MAX_FILE_BYTES,
  receiptFor,
  sealStream,
  toSealedFile,
  UPLOAD_GRACE_MS,
} from "../sealing/service.js";

/**
 * Vendors' sealed bids. Every cutoff check uses the server clock, never the
 * client's. Uploads arrive as a raw request body (application/octet-stream)
 * and are encrypted while they stream, so plaintext never lands anywhere.
 */
export const bidsRouter = Router();
bidsRouter.use("/solicitations/:id/bid", requireRole("VENDOR"));

const uploadHeaders = z.object({
  "x-file-name": z
    .string()
    .min(1)
    .max(1000)
    .transform((v, ctx) => {
      try {
        return cleanFileName(decodeURIComponent(v));
      } catch {
        ctx.addIssue({ code: "custom", message: "Malformed file name" });
        return z.NEVER;
      }
    }),
  "x-file-type": z
    .string()
    .regex(/^[\w.+-]+\/[\w.+-]+$/)
    .max(120)
    .default("application/octet-stream"),
  "x-content-sha256": z
    .string()
    .regex(/^[a-f0-9]{64}$/i, "Send the file's SHA-256 as 64 hex characters")
    .transform((v) => v.toLowerCase()),
  "content-length": z.coerce.number().int().positive().optional(),
});

/** Submissions are accepted only while the solicitation is open and before its deadline. */
const accepting = (sol: Solicitation, at: Date) =>
  sol.status === "OPEN" &&
  !sol.openedAt &&
  !!sol.submissionDeadline &&
  sol.submissionDeadline.getTime() > at.getTime();

async function publicSolicitation(req: Request) {
  const { id } = params(req, "id");
  const sol = await prisma.solicitation.findFirst({
    where: { id, status: { in: [...PUBLIC_STATUSES] } },
  });
  if (!sol) throw notFound("Solicitation not found");
  return sol;
}

async function bidState(
  sol: Solicitation,
  vendorId: string,
): Promise<VendorBidState> {
  const submission = await prisma.submission.findUnique({
    where: {
      solicitationId_vendorId: { solicitationId: sol.id, vendorId },
    },
    include: { files: { orderBy: { createdAt: "asc" } } },
  });
  return {
    status: submission?.status ?? "NONE",
    receipt: submission ? receiptFor(submission.id) : null,
    submittedAt:
      submission && submission.status !== "WITHDRAWN"
        ? submission.submittedAt.toISOString()
        : null,
    files: submission?.files.map(toSealedFile) ?? [],
    canModify: accepting(sol, new Date()),
    maxFiles: config.BID_MAX_FILES,
    maxFileBytes: MAX_FILE_BYTES,
  };
}

const closedError = () =>
  new HttpError(409, "Submissions for this solicitation are closed");

bidsRouter.get(
  "/solicitations/:id/bid",
  route(async (req, res) => {
    const sol = await publicSolicitation(req);
    res.json(await bidState(sol, currentMembership(req).organizationId));
  }),
);

bidsRouter.post(
  "/solicitations/:id/bid/files",
  route(async (req, res) => {
    // The bid's time is when its upload began; a late finish gets a short grace.
    const startedAt = new Date();
    const sol = await publicSolicitation(req);
    const vendorId = currentMembership(req).organizationId;
    const userId = currentUser(req).id;
    if (!accepting(sol, startedAt)) throw closedError();

    const headers = parse(uploadHeaders, req.headers);
    if (headers["content-length"] === undefined)
      throw new HttpError(411, "Content-Length is required");
    if (headers["content-length"] > MAX_FILE_BYTES)
      throw new HttpError(
        413,
        `Files are limited to ${config.BID_MAX_FILE_MB} MB`,
      );

    const existing = await prisma.submission.findUnique({
      where: {
        solicitationId_vendorId: { solicitationId: sol.id, vendorId },
      },
      include: { _count: { select: { files: true } } },
    });
    if (
      existing &&
      existing.status === "RECEIVED" &&
      existing._count.files >= config.BID_MAX_FILES
    ) {
      throw new HttpError(
        409,
        `A bid can hold at most ${config.BID_MAX_FILES} files`,
      );
    }

    const fileId = randomUUID();
    const objectKey = `sealed/${sol.id}/${vendorId}/${fileId}`;
    let sealed: Awaited<ReturnType<typeof sealStream>>;
    try {
      sealed = await sealStream(req, objectKey);
    } catch (error) {
      await discard(objectKey);
      throw error;
    }

    try {
      const deadline = sol.submissionDeadline?.getTime() ?? 0;
      if (Date.now() > deadline + UPLOAD_GRACE_MS) throw closedError();
      if (sealed.sha256 !== headers["x-content-sha256"]) {
        throw new HttpError(
          422,
          "The file changed in transit: its SHA-256 doesn't match the one your browser computed. Try again.",
        );
      }

      await prisma.$transaction(async (tx) => {
        const current = await tx.submission.findUnique({
          where: {
            solicitationId_vendorId: { solicitationId: sol.id, vendorId },
          },
          include: { _count: { select: { files: true } } },
        });
        if (current?.status === "OPENED") throw closedError();
        if (
          current?.status === "RECEIVED" &&
          current._count.files >= config.BID_MAX_FILES
        ) {
          throw new HttpError(
            409,
            `A bid can hold at most ${config.BID_MAX_FILES} files`,
          );
        }
        const isNewBid = !current || current.status === "WITHDRAWN";
        const submission = current
          ? await tx.submission.update({
              where: { id: current.id },
              data: {
                status: "RECEIVED",
                submittedAt: startedAt,
                submitterId: userId,
                withdrawnAt: null,
              },
            })
          : await tx.submission.create({
              data: {
                solicitationId: sol.id,
                vendorId,
                submitterId: userId,
                submittedAt: startedAt,
              },
            });

        await tx.bidFile.create({
          data: {
            id: fileId,
            submissionId: submission.id,
            uploaderId: userId,
            originalName: headers["x-file-name"],
            contentType: headers["x-file-type"],
            sizeBytes: BigInt(sealed.sizeBytes),
            sha256: sealed.sha256,
            objectKey,
            keyId: sealed.keyId,
            wrappedKey: new Uint8Array(sealed.wrappedKey),
            iv: new Uint8Array(sealed.iv),
            authTag: new Uint8Array(sealed.authTag),
          },
        });
        await recordAudit(tx, req, {
          action: "bid.file_sealed",
          entityType: "Submission",
          entityId: submission.id,
          organizationId: vendorId,
          metadata: {
            solicitationId: sol.id,
            fileId,
            sha256: sealed.sha256,
            sizeBytes: sealed.sizeBytes,
          },
        });
        if (isNewBid) {
          await recordAudit(tx, req, {
            action: "submission.received",
            entityType: "Solicitation",
            entityId: sol.id,
            organizationId: vendorId,
            public: { message: `Sealed bid received for ${sol.number}` },
          });
        }
      });
    } catch (error) {
      await discard(objectKey);
      throw error;
    }

    res.status(201).json(await bidState(sol, vendorId));
  }),
);

bidsRouter.delete(
  "/solicitations/:id/bid/files/:fileId",
  route(async (req, res) => {
    const sol = await publicSolicitation(req);
    const { fileId } = params(req, "fileId");
    const vendorId = currentMembership(req).organizationId;
    if (!accepting(sol, new Date())) throw closedError();

    const file = await prisma.bidFile.findFirst({
      where: { id: fileId, submission: { solicitationId: sol.id, vendorId } },
      include: {
        submission: { include: { _count: { select: { files: true } } } },
      },
    });
    if (!file) throw notFound("File not found");
    if (file.submission._count.files <= 1) {
      throw new HttpError(
        409,
        "This is your bid's only file. Withdraw the bid to remove it.",
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.bidFile.delete({ where: { id: file.id } });
      await tx.submission.update({
        where: { id: file.submissionId },
        data: { submittedAt: new Date() },
      });
      await recordAudit(tx, req, {
        action: "bid.file_removed",
        entityType: "Submission",
        entityId: file.submissionId,
        organizationId: vendorId,
        metadata: { solicitationId: sol.id, fileId, sha256: file.sha256 },
      });
    });
    await discard(file.objectKey);
    res.json(await bidState(sol, vendorId));
  }),
);

bidsRouter.post(
  "/solicitations/:id/bid/withdraw",
  route(async (req, res) => {
    const sol = await publicSolicitation(req);
    const vendorId = currentMembership(req).organizationId;
    if (!accepting(sol, new Date())) throw closedError();

    const submission = await prisma.submission.findUnique({
      where: {
        solicitationId_vendorId: { solicitationId: sol.id, vendorId },
      },
      include: { files: true },
    });
    if (submission?.status !== "RECEIVED")
      throw new HttpError(409, "There's no sealed bid to withdraw");

    // Withdrawn bids are returned unopened: their files are destroyed, the audit trail keeps the hashes.
    await prisma.$transaction(async (tx) => {
      await tx.bidFile.deleteMany({ where: { submissionId: submission.id } });
      await tx.submission.update({
        where: { id: submission.id },
        data: { status: "WITHDRAWN", withdrawnAt: new Date() },
      });
      await recordAudit(tx, req, {
        action: "bid.withdrawn",
        entityType: "Submission",
        entityId: submission.id,
        organizationId: vendorId,
        metadata: {
          solicitationId: sol.id,
          files: submission.files.map((f) => f.sha256),
        },
      });
    });
    await Promise.all(submission.files.map((f) => discard(f.objectKey)));
    res.json(await bidState(sol, vendorId));
  }),
);
