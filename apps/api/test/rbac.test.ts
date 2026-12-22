import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/db.js";
import { ACCOUNTS, app, ORIGIN, signIn } from "./helpers";

afterAll(() => prisma.$disconnect());

const DAY = 86_400_000;
const draft = (suffix: string, deadlineInDays = 20) => ({
  number: `HP-TEST-${suffix}`,
  title: `Test solicitation ${suffix}`,
  summary: "A solicitation created by the RBAC test suite.",
  description: "Created by automated tests to exercise the agency workflow.",
  scope: ["Do the work"],
  type: "RFQ",
  department: "Public Works",
  estimatedBudget: 125_000,
  questionDeadline: new Date(
    Date.now() + (deadlineInDays - 5) * DAY,
  ).toISOString(),
  submissionDeadline: new Date(Date.now() + deadlineInDays * DAY).toISOString(),
  commodityCodes: ["745-36"],
});

describe("role-based access", () => {
  it("requires sign-in for the vendor portal and a vendor role to use it", async () => {
    expect((await request(app).get("/api/vendor/portal")).status).toBe(401);
    const buyer = await signIn(ACCOUNTS.buyer);
    expect((await buyer.get("/api/vendor/portal")).status).toBe(403);
    const vendor = await signIn(ACCOUNTS.vendor);
    const portal = await vendor.get("/api/vendor/portal");
    expect(portal.status).toBe(200);
    // Two seeded bids; the sealing suite may add more.
    expect(portal.body.bids.length).toBeGreaterThanOrEqual(2);
    expect(portal.body.matches.length).toBeGreaterThan(0);
  });

  it("keeps vendors out of the agency workspace", async () => {
    const vendor = await signIn(ACCOUNTS.vendor);
    expect((await vendor.get("/api/agency/solicitations")).status).toBe(403);
    expect(
      (
        await vendor
          .post("/api/agency/solicitations")
          .set("Origin", ORIGIN)
          .send(draft("X"))
      ).status,
    ).toBe(403);
  });

  it("lets a buyer draft and publish, with drafts hidden from the public", async () => {
    const buyer = await signIn(ACCOUNTS.buyer);
    const created = await buyer
      .post("/api/agency/solicitations")
      .set("Origin", ORIGIN)
      .send(draft("A1"));
    expect(created.status).toBe(201);
    expect(created.body.status).toBe("DRAFT");
    const id = created.body.id as string;

    expect((await request(app).get(`/api/solicitations/${id}`)).status).toBe(
      404,
    );
    const own = await buyer.get("/api/agency/solicitations");
    expect(own.body.map((s: { id: string }) => s.id)).toContain(id);

    const published = await buyer
      .post(`/api/agency/solicitations/${id}/publish`)
      .set("Origin", ORIGIN);
    expect(published.status).toBe(200);
    expect(published.body.status).toBe("OPEN");
    expect((await request(app).get(`/api/solicitations/${id}`)).status).toBe(
      200,
    );

    const again = await buyer
      .post(`/api/agency/solicitations/${id}/publish`)
      .set("Origin", ORIGIN);
    expect(again.status).toBe(409);

    const me = (await buyer.get("/api/auth/me")).body.user.id as string;
    const audit = await prisma.auditLog.findFirst({
      where: { action: "solicitation.published", entityId: id },
    });
    expect(audit?.actorId).toBe(me);
    expect(audit?.ipAddress).toBeTruthy();
  });

  it("does not let one agency publish another agency's draft", async () => {
    const buyer = await signIn(ACCOUNTS.buyer);
    const created = await buyer
      .post("/api/agency/solicitations")
      .set("Origin", ORIGIN)
      .send(draft("B1"));
    const other = await signIn(ACCOUNTS.otherBuyer);
    const res = await other
      .post(`/api/agency/solicitations/${created.body.id as string}/publish`)
      .set("Origin", ORIGIN);
    expect(res.status).toBe(404);
    const theirs = await other.get("/api/agency/solicitations");
    expect(theirs.body.map((s: { id: string }) => s.id)).not.toContain(
      created.body.id,
    );
  });

  it("validates drafts and refuses to publish past deadlines", async () => {
    const buyer = await signIn(ACCOUNTS.buyer);
    const bad = await buyer
      .post("/api/agency/solicitations")
      .set("Origin", ORIGIN)
      .send({
        ...draft("C1"),
        questionDeadline: new Date(Date.now() + 30 * DAY).toISOString(),
      });
    expect(bad.status).toBe(400);

    const past = await buyer
      .post("/api/agency/solicitations")
      .set("Origin", ORIGIN)
      .send(draft("C2", -1));
    expect(past.status).toBe(201);
    const res = await buyer
      .post(`/api/agency/solicitations/${past.body.id as string}/publish`)
      .set("Origin", ORIGIN);
    expect(res.status).toBe(422);
  });

  it("records a vendor as plan holder on first document access, once", async () => {
    const vendor = await signIn(ACCOUNTS.vendor);
    const detail = await request(app).get("/api/solicitations/sol-2026-063");
    const before = detail.body.planHolderCount as number;
    const docId = detail.body.documents[0].id as string;
    const url = `/api/solicitations/sol-2026-063/documents/${docId}/access`;

    expect((await request(app).post(url).set("Origin", ORIGIN)).status).toBe(
      401,
    );
    const first = await vendor.post(url).set("Origin", ORIGIN);
    expect(first.status).toBe(200);
    expect(first.body.planHolderCount).toBe(before + 1);
    const second = await vendor.post(url).set("Origin", ORIGIN);
    expect(second.body.planHolderCount).toBe(before + 1);
  });

  it("persists follows per user", async () => {
    expect(
      (
        await request(app)
          .put("/api/solicitations/sol-2026-052/follow")
          .set("Origin", ORIGIN)
      ).status,
    ).toBe(401);
    const vendor = await signIn(ACCOUNTS.vendor);
    expect(
      (
        await vendor
          .put("/api/solicitations/sol-2026-052/follow")
          .set("Origin", ORIGIN)
      ).status,
    ).toBe(204);
    expect(
      (await vendor.get("/api/me/follows")).body.solicitationIds,
    ).toContain("sol-2026-052");
    expect(
      (
        await vendor
          .delete("/api/solicitations/sol-2026-052/follow")
          .set("Origin", ORIGIN)
      ).status,
    ).toBe(204);
    expect(
      (await vendor.get("/api/me/follows")).body.solicitationIds,
    ).not.toContain("sol-2026-052");
  });
});
