import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncH, HttpError } from "../lib/http.js";
import { canWrite } from "../lib/auth.js";
import { audit } from "../lib/audit.js";
import { env } from "../lib/env.js";
import { deleteObject, getObject, newKey, putObject } from "../lib/storage.js";
import { delegate, getEntity } from "../lib/entityData.js";
import { describeEvidence, DOCUMENTS, forgetEvidence } from "../lib/assessments.js";

export const documentRouter = Router();

const ALLOWED = /\.(pdf|docx?|xlsx?|csv|pptx?|png|jpe?g|gif|txt|vsdx?)$/i;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 10 } });

async function assertRecord(orgId: number, entityKey: string, entityId: number) {
  const e = getEntity(entityKey);
  const rec = await delegate(e.model).findFirst({ where: { id: entityId, orgId }, select: { id: true } });
  if (!rec) throw new HttpError(404, `${e.label} not found`);
  return e;
}

// Every document in the organisation, newest first, with the record it is attached to.
// Used to pick documents as evidence for an assessment. ?q= filters by file name.
documentRouter.get(
  "/",
  asyncH(async (req, res) => {
    const q = req.query.q ? String(req.query.q) : undefined;
    const docs = await prisma.document.findMany({
      where: { orgId: req.orgId, ...(q ? { fileName: { contains: q, mode: "insensitive" as const } } : {}) },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, fileName: true, category: true, entityType: true, entityId: true, createdAt: true },
    });
    const records = await describeEvidence(req.orgId!, docs.map((d) => ({ id: d.id, entityType: d.entityType, entityId: d.entityId })));
    res.json(docs.map((d, i) => ({ ...d, record: { kind: records[i].kind, title: records[i].title } })));
  }),
);

// List documents for a record
documentRouter.get(
  "/:entity/:id",
  asyncH(async (req, res) => {
    await assertRecord(req.orgId!, req.params.entity, Number(req.params.id));
    const docs = await prisma.document.findMany({
      where: { orgId: req.orgId, entityType: req.params.entity, entityId: Number(req.params.id) },
      orderBy: { createdAt: "desc" },
    });
    res.json(docs.map(({ storageKey: _k, ...d }) => d));
  }),
);

documentRouter.post(
  "/:entity/:id",
  canWrite,
  upload.array("files"),
  asyncH(async (req, res) => {
    const e = await assertRecord(req.orgId!, req.params.entity, Number(req.params.id));
    const files = (req.files as Express.Multer.File[]) ?? [];
    if (!files.length) throw new HttpError(400, "Choose at least one file");
    const category = z.string().max(50).optional().parse(req.body.category || undefined);
    const created = [];
    for (const f of files) {
      if (!ALLOWED.test(f.originalname)) throw new HttpError(400, `${f.originalname}: file type not allowed`);
      const key = newKey(req.orgId!, f.originalname);
      await putObject(key, f.buffer, f.mimetype);
      const doc = await prisma.document.create({
        data: {
          orgId: req.orgId!,
          entityType: req.params.entity,
          entityId: Number(req.params.id),
          fileName: f.originalname.slice(0, 255),
          contentType: f.mimetype,
          size: f.size,
          storageKey: key,
          category,
          uploadedBy: req.user!.email,
        },
      });
      await audit(req, "UPLOAD", e.label, Number(req.params.id), f.originalname);
      const { storageKey: _k, ...dto } = doc;
      created.push(dto);
    }
    res.status(201).json(created);
  }),
);

documentRouter.get(
  "/file/:docId/download",
  asyncH(async (req, res) => {
    const doc = await prisma.document.findFirst({ where: { id: Number(req.params.docId), orgId: req.orgId } });
    if (!doc) throw new HttpError(404, "Document not found");
    const data = await getObject(doc.storageKey);
    res.setHeader("Content-Type", doc.contentType || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(doc.fileName)}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(data);
  }),
);

documentRouter.delete(
  "/file/:docId",
  canWrite,
  asyncH(async (req, res) => {
    const doc = await prisma.document.findFirst({ where: { id: Number(req.params.docId), orgId: req.orgId } });
    if (!doc) throw new HttpError(404, "Document not found");
    await deleteObject(doc.storageKey);
    await prisma.document.delete({ where: { id: doc.id } });
    await forgetEvidence(req.orgId!, DOCUMENTS, doc.id);
    await audit(req, "DELETE_DOCUMENT", getEntity(doc.entityType).label, doc.entityId, doc.fileName);
    res.json({ ok: true });
  }),
);

// ---- Comments (same polymorphic pattern) ----
export const commentRouter = Router();

commentRouter.get(
  "/:entity/:id",
  asyncH(async (req, res) => {
    await assertRecord(req.orgId!, req.params.entity, Number(req.params.id));
    res.json(
      await prisma.comment.findMany({
        where: { orgId: req.orgId, entityType: req.params.entity, entityId: Number(req.params.id) },
        orderBy: { createdAt: "desc" },
      }),
    );
  }),
);

commentRouter.post(
  "/:entity/:id",
  canWrite,
  asyncH(async (req, res) => {
    const e = await assertRecord(req.orgId!, req.params.entity, Number(req.params.id));
    const { body } = z.object({ body: z.string().trim().min(1).max(4000) }).parse(req.body);
    const c = await prisma.comment.create({
      data: { orgId: req.orgId!, entityType: req.params.entity, entityId: Number(req.params.id), author: req.user!.name, body },
    });
    await audit(req, "COMMENT", e.label, Number(req.params.id));
    res.status(201).json(c);
  }),
);
