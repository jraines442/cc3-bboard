import { createHash } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/db.js";
import { ACCOUNTS, app, ORIGIN, signIn, TEST_PASSWORD } from "./helpers";

afterAll(() => prisma.$disconnect());

const sessionCookie = (res: request.Response) =>
  ([] as string[])
    .concat(res.headers["set-cookie"] ?? [])
    .find((c) => c.startsWith("bidboard_session="));

describe("authentication", () => {
  it("logs in with an httpOnly, SameSite session cookie", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Origin", ORIGIN)
      .send({ email: ACCOUNTS.vendor, password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.memberships[0]).toMatchObject({
      role: "VENDOR",
      organizationType: "VENDOR",
    });
    const cookie = sessionCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("stores only a hash of the session token", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Origin", ORIGIN)
      .send({ email: ACCOUNTS.buyer, password: TEST_PASSWORD });
    const token = decodeURIComponent(
      sessionCookie(res)?.split(";")[0]?.split("=")[1] ?? "",
    );
    expect(token.length).toBeGreaterThan(30);
    expect(await prisma.session.count({ where: { tokenHash: token } })).toBe(0);
    const hashed = createHash("sha256").update(token).digest("hex");
    expect(await prisma.session.count({ where: { tokenHash: hashed } })).toBe(
      1,
    );
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await request(app)
      .post("/api/auth/login")
      .set("Origin", ORIGIN)
      .send({ email: ACCOUNTS.vendor, password: "not-the-password" });
    const unknown = await request(app)
      .post("/api/auth/login")
      .set("Origin", ORIGIN)
      .send({ email: "nobody@example.com", password: "not-the-password" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("revokes the session on logout", async () => {
    const agent = await signIn(ACCOUNTS.vendor);
    expect((await agent.get("/api/auth/me")).body.user.email).toBe(
      ACCOUNTS.vendor,
    );
    expect(
      (await agent.post("/api/auth/logout").set("Origin", ORIGIN)).status,
    ).toBe(204);
    expect((await agent.get("/api/auth/me")).body.user).toBeNull();
  });

  it("registers a vendor with an organization and signs them in", async () => {
    const agent = request.agent(app);
    const email = `new-vendor-${Date.now()}@example.com`;
    const res = await agent
      .post("/api/auth/register")
      .set("Origin", ORIGIN)
      .send({
        name: "Pat Example",
        email,
        password: "a-long-enough-password",
        organizationName: "Example Paving LLC",
        classifications: ["Small Business"],
      });
    expect(res.status).toBe(201);
    expect(res.body.user.memberships[0]).toMatchObject({
      role: "VENDOR",
      organizationName: "Example Paving LLC",
    });
    expect((await agent.get("/api/auth/me")).body.user.email).toBe(email);

    const dup = await request(app)
      .post("/api/auth/register")
      .set("Origin", ORIGIN)
      .send({
        name: "Pat Again",
        email,
        password: "a-long-enough-password",
        organizationName: "Duplicate LLC",
      });
    expect(dup.status).toBe(409);
  });

  it("rejects weak passwords", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set("Origin", ORIGIN)
      .send({
        name: "Short Pass",
        email: "short@example.com",
        password: "short",
        organizationName: "Short LLC",
      });
    expect(res.status).toBe(400);
  });

  it("blocks state-changing requests from other origins", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://evil.example")
      .send({ email: ACCOUNTS.vendor, password: TEST_PASSWORD });
    expect(res.status).toBe(403);
  });
});
