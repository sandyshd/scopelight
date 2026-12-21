import { Router, type Request } from "express";
import { prisma } from "../lib/db.js";
import { asyncH } from "../lib/http.js";
import { canAdmin, canWrite } from "../lib/auth.js";
import { audit } from "../lib/audit.js";
import { actorOf } from "../lib/records.js";
import {
  addEvidence, getAssessment, listAssessments, removeEvidence, saveAnswer, setAssessmentArchived, setCompleted, startAssessment, updateDetails,
} from "../lib/assessments.js";
import { assessmentWorkbook, exportFileName } from "../lib/assessmentExport.js";

// Assessments for the signed-in organisation. Anyone can read them (auditors included);
// merchant users answer requirements; merchant admins start, complete and archive them.
export const assessmentRouter = Router();

const id = (v: string) => Number(v);

assessmentRouter.get(
  "/",
  asyncH(async (req, res) => {
    res.json(await listAssessments(req.orgId!, req.query.archived === "true"));
  }),
);

assessmentRouter.post(
  "/",
  canAdmin,
  asyncH(async (req, res) => {
    res.status(201).json(await startAssessment(actorOf(req), req.body ?? {}));
  }),
);

assessmentRouter.get(
  "/:id",
  asyncH(async (req, res) => {
    res.json(await getAssessment(req.orgId!, id(req.params.id)));
  }),
);

assessmentRouter.put(
  "/:id",
  canAdmin,
  asyncH(async (req, res) => {
    await updateDetails(actorOf(req), id(req.params.id), req.body ?? {});
    res.json({ ok: true });
  }),
);

const ACTIONS: Record<string, (req: Request) => Promise<void>> = {
  complete: (req) => setCompleted(actorOf(req), id(req.params.id), true),
  reopen: (req) => setCompleted(actorOf(req), id(req.params.id), false),
  archive: (req) => setAssessmentArchived(actorOf(req), id(req.params.id), true),
  restore: (req) => setAssessmentArchived(actorOf(req), id(req.params.id), false),
};
for (const [action, run] of Object.entries(ACTIONS)) {
  assessmentRouter.post(
    `/:id/${action}`,
    canAdmin,
    asyncH(async (req, res) => {
      await run(req);
      res.json({ ok: true });
    }),
  );
}

assessmentRouter.put(
  "/:id/responses/:responseId",
  canWrite,
  asyncH(async (req, res) => {
    await saveAnswer(actorOf(req), id(req.params.id), id(req.params.responseId), req.body ?? {});
    res.json({ ok: true });
  }),
);

assessmentRouter.post(
  "/:id/responses/:responseId/evidence",
  canWrite,
  asyncH(async (req, res) => {
    res.status(201).json(await addEvidence(actorOf(req), id(req.params.id), id(req.params.responseId), req.body ?? {}));
  }),
);

assessmentRouter.delete(
  "/:id/responses/:responseId/evidence/:evidenceId",
  canWrite,
  asyncH(async (req, res) => {
    await removeEvidence(actorOf(req), id(req.params.id), id(req.params.responseId), id(req.params.evidenceId));
    res.json({ ok: true });
  }),
);

assessmentRouter.get(
  "/:id/export",
  asyncH(async (req, res) => {
    const a = await getAssessment(req.orgId!, id(req.params.id));
    const org = await prisma.organization.findUnique({ where: { id: req.orgId! }, select: { name: true } });
    const wb = assessmentWorkbook(a, org?.name ?? "");
    await audit(req, "EXPORT", "Assessment", a.id, `${a.progress.answered} of ${a.progress.total} answered`);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${exportFileName(a.name)}"`);
    await wb.xlsx.write(res);
    res.end();
  }),
);
