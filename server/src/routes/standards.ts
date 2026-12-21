import { Router } from "express";
import { SAQ_TYPES } from "../../../shared/entities.js";
import { prisma } from "../lib/db.js";
import { asyncH, HttpError } from "../lib/http.js";

// Security standards and their requirements. Shared by every organisation, so any
// signed-in user can read them, including platform admins with no organisation open.
export const standardsRouter = Router();

standardsRouter.get(
  "/",
  asyncH(async (_req, res) => {
    const rows = await prisma.standard.findMany({
      orderBy: [{ name: "asc" }, { version: "desc" }],
      select: { id: true, name: true, version: true, published: true, _count: { select: { requirements: true } } },
    });
    res.json(rows.map(({ _count, ...s }) => ({ ...s, requirementCount: _count.requirements })));
  }),
);

// ?saq=B-IP lists only the requirements in that SAQ
standardsRouter.get(
  "/:id/requirements",
  asyncH(async (req, res) => {
    const id = Number(req.params.id);
    const standard = Number.isInteger(id) ? await prisma.standard.findUnique({ where: { id }, select: { id: true } }) : null;
    if (!standard) throw new HttpError(404, "Standard not found");
    const saq = req.query.saq === undefined ? undefined : String(req.query.saq);
    if (saq !== undefined && !SAQ_TYPES.includes(saq)) throw new HttpError(400, `saq must be one of: ${SAQ_TYPES.join(", ")}`);
    const rows = await prisma.requirement.findMany({
      where: { standardId: id, ...(saq ? { saqTypes: { has: saq } } : {}) },
      orderBy: { position: "asc" },
      select: { id: true, number: true, principal: true, summary: true, appliesTo: true, frequency: true, effectiveDate: true, milestone: true, saqTypes: true },
    });
    res.json(rows.map((r) => ({ ...r, effectiveDate: r.effectiveDate?.toISOString().slice(0, 10) ?? null })));
  }),
);
