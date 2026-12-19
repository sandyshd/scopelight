import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { ENTITIES } from "../../../shared/entities.js";
import { asyncH, HttpError } from "../lib/http.js";
import { canAdmin, canWrite } from "../lib/auth.js";
import { audit } from "../lib/audit.js";
import { buildData, delegate, getEntity, includeFor, searchWhere, toDto } from "../lib/entityData.js";

export const entityRouter = Router();

entityRouter.get("/", (_req, res) => {
  res.json(ENTITIES);
});

// Summary counts for all registers (sidebar badges, dashboard)
entityRouter.get(
  "/_counts",
  asyncH(async (req, res) => {
    const out: Record<string, number> = {};
    await Promise.all(
      ENTITIES.map(async (e) => {
        out[e.key] = await delegate(e.model).count({ where: { orgId: req.orgId, archived: false } });
      }),
    );
    res.json(out);
  }),
);

entityRouter.get(
  "/:key",
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    const archived = req.query.archived === "true";
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize ?? 25)));
    const sortField = String(req.query.sort ?? "");
    const dir = req.query.dir === "asc" ? "asc" : "desc";
    const scalarSort = e.fields.find((f) => f.name === sortField && !["ref", "multiref"].includes(f.type));
    const where: Record<string, unknown> = { orgId: req.orgId, archived, ...searchWhere(e, req.query.q ? String(req.query.q) : undefined) };
    // Simple equality filters: ?f.rating=HIGH&f.channelId=3
    for (const [k, v] of Object.entries(req.query)) {
      if (!k.startsWith("f.") || v === "") continue;
      const field = e.fields.find((f) => f.name === k.slice(2));
      if (!field) continue;
      if (field.type === "ref") where[field.name] = Number(v);
      else if (field.type === "multiref") where[field.name] = { some: { id: Number(v) } };
      else if (field.type === "bool") where[field.name] = v === "true";
      else if (field.type === "select") where[field.name] = String(v);
    }
    const [total, rows] = await Promise.all([
      delegate(e.model).count({ where }),
      delegate(e.model).findMany({
        where,
        include: includeFor(e, false),
        orderBy: scalarSort ? { [scalarSort.name]: dir } : { id: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    res.json({ total, page, pageSize, items: rows.map((r: unknown) => toDto(e, r)) });
  }),
);

entityRouter.get(
  "/:key/options",
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    const rows = await delegate(e.model).findMany({
      where: { orgId: req.orgId, archived: false },
      select: { id: true, [e.titleField]: true },
      orderBy: { [e.titleField]: "asc" },
      take: 1000,
    });
    res.json(rows.map((r: Record<string, unknown>) => ({ id: r.id, title: String(r[e.titleField]) })));
  }),
);

// Change history for one record (from the audit trail)
entityRouter.get(
  "/:key/:id/activity",
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    const id = Number(req.params.id);
    const exists = await delegate(e.model).findFirst({ where: { id, orgId: req.orgId }, select: { id: true } });
    if (!exists) throw new HttpError(404, `${e.label} not found`);
    res.json(
      await prisma.auditLog.findMany({
        where: { orgId: req.orgId, entityType: e.label, entityId: id },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, action: true, detail: true, userEmail: true, createdAt: true },
      }),
    );
  }),
);

// Archive or restore many records at once
entityRouter.post(
  "/:key/bulk",
  canWrite,
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    const { action, ids } = z.object({ action: z.enum(["archive", "restore"]), ids: z.array(z.number().int()).min(1).max(500) }).parse(req.body);
    const n = await delegate(e.model).updateMany({ where: { id: { in: ids }, orgId: req.orgId }, data: { archived: action === "archive" } });
    for (const id of ids) await audit(req, action.toUpperCase(), e.label, id, "bulk action");
    res.json({ updated: n.count });
  }),
);

entityRouter.get(
  "/:key/:id",
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    const row = await delegate(e.model).findFirst({ where: { id: Number(req.params.id), orgId: req.orgId }, include: includeFor(e, true) });
    if (!row) throw new HttpError(404, `${e.label} not found`);
    res.json(toDto(e, row));
  }),
);

entityRouter.post(
  "/:key",
  canWrite,
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    const data = await buildData(e, req.body ?? {}, req.orgId!, "create");
    const row = await delegate(e.model).create({ data: { ...data, org: { connect: { id: req.orgId } } }, include: includeFor(e, true) });
    await audit(req, "CREATE", e.label, row.id, String(row[e.titleField]));
    res.status(201).json(toDto(e, row));
  }),
);

entityRouter.put(
  "/:key/:id",
  canWrite,
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    const id = Number(req.params.id);
    const existing = await delegate(e.model).findFirst({ where: { id, orgId: req.orgId } });
    if (!existing) throw new HttpError(404, `${e.label} not found`);
    const data = await buildData(e, { ...(req.body ?? {}), id }, req.orgId!, "update");
    const row = await delegate(e.model).update({ where: { id }, data, include: includeFor(e, true) });
    const changed = Object.keys(data).filter((k) => JSON.stringify(existing[k]) !== JSON.stringify(data[k]));
    await audit(req, "UPDATE", e.label, id, `fields: ${changed.join(", ")}`);
    res.json(toDto(e, row));
  }),
);

for (const action of ["archive", "restore"] as const) {
  entityRouter.post(
    `/:key/:id/${action}`,
    canWrite,
    asyncH(async (req, res) => {
      const e = getEntity(req.params.key);
      const id = Number(req.params.id);
      const n = await delegate(e.model).updateMany({ where: { id, orgId: req.orgId }, data: { archived: action === "archive" } });
      if (!n.count) throw new HttpError(404, `${e.label} not found`);
      await audit(req, action.toUpperCase(), e.label, id);
      res.json({ ok: true });
    }),
  );
}

entityRouter.delete(
  "/:key/:id",
  canAdmin,
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    const id = Number(req.params.id);
    const existing = await delegate(e.model).findFirst({ where: { id, orgId: req.orgId } });
    if (!existing) throw new HttpError(404, `${e.label} not found`);
    if (!existing.archived) throw new HttpError(400, "Archive the record before deleting it");
    await delegate(e.model).delete({ where: { id } });
    await audit(req, "DELETE", e.label, id, String(existing[e.titleField]));
    res.json({ ok: true });
  }),
);
