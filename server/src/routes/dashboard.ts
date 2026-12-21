import { Router } from "express";
import { prisma } from "../lib/db.js";
import { asyncH } from "../lib/http.js";
import { complianceStatus } from "../lib/complianceStatus.js";

export const dashboardRouter = Router();

dashboardRouter.get(
  "/",
  asyncH(async (req, res) => {
    const orgId = req.orgId!;
    const [status, recent] = await Promise.all([
      complianceStatus(orgId),
      prisma.auditLog.findMany({ where: { orgId, action: { notIn: ["LOGIN", "LOGIN_FAILED"] } }, orderBy: { createdAt: "desc" }, take: 12 }),
    ]);
    res.json({ ...status, recent });
  }),
);
