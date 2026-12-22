import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import type { Db } from "./db.js";

type Tx = Prisma.TransactionClient | Db;

export interface AuditEvent {
  action: string;
  entityType: string;
  entityId: string;
  organizationId?: string | null;
  /** Defaults to the signed-in user; pass it when the session doesn't exist yet (login, register). */
  actorId?: string;
  /** Public events appear in the activity feed; `message` is what they say. */
  public?: { message: string };
  metadata?: Record<string, Prisma.InputJsonValue>;
}

/**
 * Append an audit record with actor, IP and UTC timestamp. Rows are immutable:
 * a database trigger rejects UPDATE, DELETE and TRUNCATE on AuditLog.
 */
export function recordAudit(tx: Tx, req: Request, event: AuditEvent) {
  return tx.auditLog.create({
    data: {
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
      organizationId: event.organizationId ?? null,
      actorId: event.actorId ?? req.auth?.user.id ?? null,
      ipAddress: req.ip ?? null,
      metadata: {
        ...event.metadata,
        ...(event.public
          ? { public: true, message: event.public.message }
          : {}),
      },
    },
  });
}
