import type { Request } from "express";
import { prisma } from "./db.js";

/** Who did something: an Express request, or the same details from elsewhere. */
export type AuditActor = Pick<Request, "orgId" | "user" | "ip">;

export async function audit(
  actor: AuditActor,
  action: string,
  entityType?: string,
  entityId?: number,
  detail?: string,
  orgOverride?: number | null,
) {
  try {
    await prisma.auditLog.create({
      data: {
        orgId: orgOverride !== undefined ? orgOverride : actor.orgId ?? null,
        userEmail: actor.user?.email ?? null,
        action,
        entityType,
        entityId,
        detail: detail?.slice(0, 2000),
        ip: actor.ip,
      },
    });
  } catch (e) {
    console.error("audit log failed", e);
  }
}
