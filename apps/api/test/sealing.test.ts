import { createHash } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/db.js";
import type { MemoryStore } from "../src/storage.js";
import { storage } from "../src/storage.js";
import { ACCOUNTS, app, ORIGIN, signIn } from "./helpers";

afterAll(() => prisma.$disconnect());

const DAY = 86_400_000;
const store = storage as MemoryStore;
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

type Agent = Awaited<ReturnType<typeof signIn>>;
let vendor: Agent;
let buyer: Agent;

/** A fresh Harbor Point solicitation, published through the API. */
async function openSolicitation(suffix: string) {
  const created = await buyer
    .post("/api/agency/solicitations")
    .set("Origin", ORIGIN)
    .send({
      number: `HP-SEAL-${suffix}-${Date.now().toString(36)}`,
      title: `Sealed bid test ${suffix}`,
      summary: "A solicitation created by the sealed-bid test suite.",
      description: "Exercises upload, cutoff, opening and tabulation.",
      type: "ITB",
      department: "Public Works",
      submissionDeadline: new Date(Date.now() + 10 * DAY).toISOString(),
    });
  expect(created.status).toBe(201);
  const id = created.body.id as string;
  const published = await buyer
    .post(`/api/agency/solicitations/${id}/publish`)
    .set("Origin", ORIGIN);
  expect(published.status).toBe(200);
  return id;
}

/** Moves a deadline into the past, as if time had passed. */
const closeNow = (id: string) =>
  prisma.solicitation.update({
    where: { id },
    data: { submissionDeadline: new Date(Date.now() - 60_000) },
  });

function upload(
  agent: Agent,
  id: string,
  body: Buffer,
  { name = "proposal.pdf", hash = sha256(body) } = {},
) {
  return agent
    .post(`/api/solicitations/${id}/bid/files`)
    .set("Origin", ORIGIN)
    .set("Content-Type", "application/octet-stream")
    .set("X-File-Name", encodeURIComponent(name))
    .set("X-File-Type", "application/pdf")
    .set("X-Content-SHA256", hash)
    .send(body);
}

const sealedObjects = (id: string) =>
  [...store.objects.keys()].filter((k) => k.startsWith(`sealed/${id}/`));

beforeAll(async () => {
  vendor = await signIn(ACCOUNTS.vendor);
  buyer = await signIn(ACCOUNTS.buyer);
});

describe("sealed bid submission", () => {
  it("encrypts uploads at rest and returns a SHA-256 receipt", async () => {
    const id = await openSolicitation("enc");
    const plaintext = Buffer.from("%PDF-1.7 Base bid: $482,150.00 ".repeat(50));
    const res = await upload(vendor, id, plaintext, {
      name: "C:\\bids\\bid.pdf",
    });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("RECEIVED");
    expect(res.body.receipt).toMatch(/^SB-[A-Z0-9]{8}$/);
    expect(res.body.files).toHaveLength(1);
    expect(res.body.files[0]).toMatchObject({
      name: "bid.pdf",
      sizeBytes: plaintext.length,
      sha256: sha256(plaintext),
    });

    const [key] = sealedObjects(id);
    const stored = store.objects.get(key ?? "");
    expect(stored).toBeDefined();
    expect(stored?.includes(Buffer.from("482,150"))).toBe(false);
    expect(stored?.length).toBe(plaintext.length); // GCM adds no padding

    // The public sees a count, never a vendor or an amount.
    const detail = await request(app).get(`/api/solicitations/${id}`);
    expect(detail.body.sealedSubmissionCount).toBe(1);
    expect(detail.body.tabulation).toBeNull();
    expect(JSON.stringify(detail.body)).not.toContain("Bluewater");
  });

  it("rejects a file whose hash doesn't match and keeps nothing", async () => {
    const id = await openSolicitation("hash");
    const res = await upload(vendor, id, Buffer.from("real bytes"), {
      hash: sha256(Buffer.from("other bytes")),
    });
    expect(res.status).toBe(422);
    expect(sealedObjects(id)).toHaveLength(0);
    expect(
      await prisma.submission.count({ where: { solicitationId: id } }),
    ).toBe(0);
  });

  it("enforces the size and file-count limits", async () => {
    const id = await openSolicitation("limits");
    // Refused from Content-Length before the body is read; the client may see
    // the 413 or a reset, since the server stops reading mid-upload.
    const big = await upload(vendor, id, Buffer.alloc(1024 * 1024 + 1, 1)).then(
      (r) => r.status,
      (e: NodeJS.ErrnoException) => e.code,
    );
    expect([413, "ECONNRESET", "EPIPE"]).toContain(big);
    expect(sealedObjects(id)).toHaveLength(0);

    for (const n of [1, 2, 3])
      expect((await upload(vendor, id, Buffer.from(`file ${n}`))).status).toBe(
        201,
      );
    expect((await upload(vendor, id, Buffer.from("file 4"))).status).toBe(409);
  });

  it("refuses uploads, removals and withdrawals after the deadline", async () => {
    const id = await openSolicitation("late");
    const first = await upload(vendor, id, Buffer.from("on time"));
    expect(first.status).toBe(201);
    await closeNow(id);

    expect((await upload(vendor, id, Buffer.from("too late"))).status).toBe(
      409,
    );
    const fileId = first.body.files[0].id as string;
    expect(
      (
        await vendor
          .delete(`/api/solicitations/${id}/bid/files/${fileId}`)
          .set("Origin", ORIGIN)
      ).status,
    ).toBe(409);
    expect(
      (
        await vendor
          .post(`/api/solicitations/${id}/bid/withdraw`)
          .set("Origin", ORIGIN)
      ).status,
    ).toBe(409);
    const state = await vendor.get(`/api/solicitations/${id}/bid`);
    expect(state.body.canModify).toBe(false);
    expect(state.body.files).toHaveLength(1);
  });

  it("withdraws before the deadline and destroys the files", async () => {
    const id = await openSolicitation("withdraw");
    await upload(vendor, id, Buffer.from("a"));
    await upload(vendor, id, Buffer.from("b"));
    expect(sealedObjects(id)).toHaveLength(2);

    const res = await vendor
      .post(`/api/solicitations/${id}/bid/withdraw`)
      .set("Origin", ORIGIN);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("WITHDRAWN");
    expect(res.body.files).toHaveLength(0);
    expect(sealedObjects(id)).toHaveLength(0);

    const detail = await request(app).get(`/api/solicitations/${id}`);
    expect(detail.body.sealedSubmissionCount).toBe(0);

    // Re-bidding after a withdrawal works and counts again.
    expect((await upload(vendor, id, Buffer.from("c"))).body.status).toBe(
      "RECEIVED",
    );
  });

  it("is vendor-only", async () => {
    const id = await openSolicitation("roles");
    expect(
      (await upload(buyer, id, Buffer.from("buyer can't bid"))).status,
    ).toBe(403);
    expect(
      (await request(app).get(`/api/solicitations/${id}/bid`)).status,
    ).toBe(401);
  });
});

describe("official bid opening", () => {
  it("keeps bids sealed until an audited opening after the deadline", async () => {
    const id = await openSolicitation("open");
    const plaintext = Buffer.from("Total base bid: $991,000.00");
    const up = await upload(vendor, id, plaintext, { name: "Bid Form.pdf" });
    const submissionId = (
      await prisma.submission.findFirstOrThrow({
        where: { solicitationId: id },
      })
    ).id;
    const fileId = up.body.files[0].id as string;

    // Before the deadline: count only, no opening, no download.
    const before = await buyer.get(`/api/agency/solicitations/${id}/bids`);
    expect(before.status).toBe(200);
    expect(before.body.sealedCount).toBe(1);
    expect(before.body.bids).toBeNull();
    expect(
      (
        await buyer
          .post(`/api/agency/solicitations/${id}/open`)
          .set("Origin", ORIGIN)
      ).status,
    ).toBe(409);
    expect(
      (await buyer.get(`/api/agency/bids/${submissionId}/files/${fileId}`))
        .status,
    ).toBe(409);

    // Another agency can't see it at all.
    const other = await signIn(ACCOUNTS.otherBuyer);
    expect(
      (await other.get(`/api/agency/solicitations/${id}/bids`)).status,
    ).toBe(404);

    await closeNow(id);
    const opened = await buyer
      .post(`/api/agency/solicitations/${id}/open`)
      .set("Origin", ORIGIN);
    expect(opened.status).toBe(200);
    expect(opened.body.openedAt).not.toBeNull();
    expect(opened.body.bids).toHaveLength(1);
    expect(opened.body.bids[0].vendor).toBe(
      "Bluewater Civil & Technology Group",
    );

    // Once only.
    expect(
      (
        await buyer
          .post(`/api/agency/solicitations/${id}/open`)
          .set("Origin", ORIGIN)
      ).status,
    ).toBe(409);
    expect(
      (await other.get(`/api/agency/bids/${submissionId}/files/${fileId}`))
        .status,
    ).toBe(404);

    const download = await buyer
      .get(`/api/agency/bids/${submissionId}/files/${fileId}`)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => done(null, Buffer.concat(chunks)));
      });
    expect(download.status).toBe(200);
    expect(download.headers["content-disposition"]).toContain("attachment");
    expect((download.body as Buffer).equals(plaintext)).toBe(true);

    const actions = (
      await prisma.auditLog.findMany({
        where: { OR: [{ entityId: id }, { entityId: submissionId }] },
        select: { action: true, actorId: true, ipAddress: true },
      })
    ).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "submission.received",
        "bid.file_sealed",
        "bids.opened",
        "bid.file_downloaded",
      ]),
    );

    const activity = await request(app).get("/api/activity");
    expect(
      (activity.body as { message: string }[]).some((a) =>
        a.message.includes("1 sealed bid opened"),
      ),
    ).toBe(true);
  });

  it("refuses to serve a file whose ciphertext was altered", async () => {
    const id = await openSolicitation("tamper");
    const up = await upload(vendor, id, Buffer.from("x".repeat(5000)));
    await closeNow(id);
    await buyer
      .post(`/api/agency/solicitations/${id}/open`)
      .set("Origin", ORIGIN);

    const [key] = sealedObjects(id);
    const bytes = store.objects.get(key ?? "");
    if (!bytes || !key) throw new Error("missing object");
    const tampered = Buffer.from(bytes);
    tampered[100] = (tampered[100] ?? 0) ^ 0xff;
    store.objects.set(key, tampered);

    const submissionId = (
      await prisma.submission.findFirstOrThrow({
        where: { solicitationId: id },
      })
    ).id;
    const fileId = up.body.files[0].id as string;
    // Either an error status or a cut connection: never a complete 200 body.
    const outcome = await buyer
      .get(`/api/agency/bids/${submissionId}/files/${fileId}`)
      .then(
        (r) => r.status,
        () => "aborted",
      );
    expect(outcome).not.toBe(200);
  });

  it("publishes a bid tab only when the buyer says so", async () => {
    const id = await openSolicitation("tab");
    await upload(vendor, id, Buffer.from("bid"));
    await closeNow(id);
    const opened = await buyer
      .post(`/api/agency/solicitations/${id}/open`)
      .set("Origin", ORIGIN);
    const submissionId = opened.body.bids[0].submissionId as string;
    const entries = [{ submissionId, bidAmount: 412_500, responsive: true }];

    const saved = await buyer
      .put(`/api/agency/solicitations/${id}/tabulation`)
      .set("Origin", ORIGIN)
      .send({ entries, publish: false });
    expect(saved.status).toBe(200);
    expect(saved.body.bids[0].bidAmount).toBe(412_500);
    expect(
      (await request(app).get(`/api/solicitations/${id}`)).body.tabulation,
    ).toBeNull();

    const published = await buyer
      .put(`/api/agency/solicitations/${id}/tabulation`)
      .set("Origin", ORIGIN)
      .send({ entries, publish: true });
    expect(published.body.tabulationPublishedAt).not.toBeNull();
    const detail = await request(app).get(`/api/solicitations/${id}`);
    expect(detail.body.status).toBe("PENDING_AWARD");
    expect(detail.body.tabulation).toEqual([
      expect.objectContaining({
        vendor: "Bluewater Civil & Technology Group",
        amount: 412_500,
        compliant: true,
      }),
    ]);

    // Entries must belong to this solicitation.
    const foreign = await buyer
      .put(`/api/agency/solicitations/${id}/tabulation`)
      .set("Origin", ORIGIN)
      .send({
        entries: [{ submissionId: "nope", bidAmount: 1, responsive: true }],
        publish: true,
      });
    expect(foreign.status).toBe(400);
  });

  it("serves server time for client clock sync", async () => {
    const res = await request(app).get("/api/time");
    expect(Math.abs(res.body.epochMs - Date.now())).toBeLessThan(5_000);
  });
});
