import type { Request } from "express";
import { prisma } from "./db.js";

export async function audit(
  req: Request,
  action: string,
  entityType?: string,
  entityId?: number,
  detail?: string,
  orgOverride?: number | null,
) {
  try {
    await prisma.auditLog.create({
      data: {
        orgId: orgOverride !== undefined ? orgOverride : req.orgId ?? null,
        userEmail: req.user?.email ?? null,
        action,
        entityType,
        entityId,
        detail: detail?.slice(0, 2000),
        ip: req.ip,
      },
    });
  } catch (e) {
    console.error("audit log failed", e);
  }
}
