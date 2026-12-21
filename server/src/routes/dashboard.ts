import { Router } from "express";
import { prisma } from "../lib/db.js";
import { asyncH } from "../lib/http.js";
import { complianceStatus } from "../lib/complianceStatus.js";
import { listAssessments } from "../lib/assessments.js";

export const dashboardRouter = Router();

dashboardRouter.get(
  "/",
  asyncH(async (req, res) => {
    const orgId = req.orgId!;
    const [status, recent, assessments] = await Promise.all([
      complianceStatus(orgId),
      prisma.auditLog.findMany({ where: { orgId, action: { notIn: ["LOGIN", "LOGIN_FAILED"] } }, orderBy: { createdAt: "desc" }, take: 12 }),
      listAssessments(orgId),
    ]);
    res.json({ ...status, recent, assessments: assessments.slice(0, 4) });
  }),
);
