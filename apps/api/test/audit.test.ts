import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/db.js";
import { ACCOUNTS, signIn } from "./helpers";

afterAll(() => prisma.$disconnect());

describe("audit log", () => {
  it("records logins with actor, IP and timestamp", async () => {
    // Compare row counts, not clocks: the DB (in Docker) and Node can drift apart.
    const where = { action: "auth.login", actor: { email: ACCOUNTS.admin } };
    const before = await prisma.auditLog.count({ where });
    await signIn(ACCOUNTS.admin);
    expect(await prisma.auditLog.count({ where })).toBe(before + 1);
    const row = await prisma.auditLog.findFirst({
      where,
      orderBy: { occurredAt: "desc" },
    });
    expect(row?.ipAddress).toBeTruthy();
    expect(row?.occurredAt).toBeInstanceOf(Date);
  });

  it("is append-only at the database level", async () => {
    const row = await prisma.auditLog.findFirstOrThrow();
    await expect(
      prisma.auditLog.update({
        where: { id: row.id },
        data: { action: "tampered" },
      }),
    ).rejects.toThrow(/append-only/);
    await expect(
      prisma.auditLog.delete({ where: { id: row.id } }),
    ).rejects.toThrow(/append-only/);
    await expect(
      prisma.$executeRawUnsafe('TRUNCATE "AuditLog"'),
    ).rejects.toThrow(/append-only/);
    expect(
      await prisma.auditLog.findUnique({ where: { id: row.id } }),
    ).toMatchObject({ action: row.action });
  });
});
