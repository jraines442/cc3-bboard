import type {
  SolicitationDetail,
  SolicitationListResponse,
} from "@cc3-bboard/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "./helpers";

describe("public bid board", () => {
  // Other test files publish solicitations, so assert invariants, not seed totals.
  it("lists every public solicitation with consistent facet counts", async () => {
    const res = await request(app).get("/api/solicitations");
    expect(res.status).toBe(200);
    const body = res.body as SolicitationListResponse;
    expect(body.total).toBeGreaterThanOrEqual(13);
    const facetTotal = body.facets.status.reduce((sum, f) => sum + f.count, 0);
    expect(facetTotal).toBe(body.total);
    const open = (await request(app).get("/api/solicitations?status=ACTIVE"))
      .body as SolicitationListResponse;
    expect(body.facets.status.find((f) => f.value === "OPEN")?.count).toBe(
      open.total,
    );
  });

  it("filters to bids open right now, soonest deadline first", async () => {
    const body = (await request(app).get("/api/solicitations?status=ACTIVE"))
      .body as SolicitationListResponse;
    expect(body.items.every((s) => s.status === "OPEN")).toBe(true);
    const deadlines = body.items.map((s) => s.submissionDeadline);
    expect(deadlines).toEqual([...deadlines].sort());
  });

  it("searches across titles, agencies and commodity codes", async () => {
    const byTitle = (await request(app).get("/api/solicitations?q=fiber"))
      .body as SolicitationListResponse;
    expect(byTitle.items.map((s) => s.number)).toEqual(["HP-IT-2026-052"]);
    const byCode = (await request(app).get("/api/solicitations?q=541519"))
      .body as SolicitationListResponse;
    expect(byCode.total).toBeGreaterThanOrEqual(2);
  });

  it("rejects malformed queries", async () => {
    const res = await request(app).get("/api/solicitations?status=NOPE");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid request");
  });

  it("never reveals sealed bid contents before opening", async () => {
    const body = (await request(app).get("/api/solicitations/sol-2026-041"))
      .body as SolicitationDetail;
    expect(body.status).toBe("OPEN");
    expect(body.sealedSubmissionCount).toBeGreaterThan(0);
    expect(body.tabulation).toBeNull();
  });

  it("publishes the tabulation once bids are opened and awarded", async () => {
    const body = (await request(app).get("/api/solicitations/sol-2026-009"))
      .body as SolicitationDetail;
    expect(body.status).toBe("AWARDED");
    expect(body.awardedVendor).toBe("Bluewater Cyber Defense");
    expect(body.tabulation?.filter((r) => r.awarded)).toHaveLength(1);
    expect(body.timeline.map((t) => t.kind)).toContain("opening");
  });

  it("keeps question askers anonymous", async () => {
    const body = (await request(app).get("/api/solicitations/sol-2026-041"))
      .body as SolicitationDetail;
    expect(body.questions.length).toBeGreaterThan(0);
    expect(JSON.stringify(body.questions)).not.toMatch(/asker|@/i);
  });

  it("returns 404 for unknown or malformed ids", async () => {
    expect(
      (await request(app).get("/api/solicitations/does-not-exist")).status,
    ).toBe(404);
    expect(
      (await request(app).get("/api/solicitations/..%2F..%2Fetc")).status,
    ).toBe(404);
  });

  it("reports live stats that agree with the list, and a public activity feed", async () => {
    const stats = await request(app).get("/api/stats");
    const open = (await request(app).get("/api/solicitations?status=ACTIVE"))
      .body as SolicitationListResponse;
    expect(stats.body).toMatchObject({ openCount: open.total, agencies: 4 });
    expect(stats.body.registeredVendors).toBeGreaterThanOrEqual(48);
    const activity = await request(app).get("/api/activity");
    expect(activity.body.length).toBeGreaterThan(5);
    expect(activity.body[0]).toHaveProperty("message");
  });

  it("sends rate-limit headers", async () => {
    const res = await request(app).get("/api/stats");
    expect(
      res.headers["ratelimit-policy"] ?? res.headers["ratelimit"],
    ).toBeDefined();
  });
});
