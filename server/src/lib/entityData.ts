import { ENTITY_BY_KEY, type EntityDef, type FieldDef } from "../../../shared/entities.js";
import { prisma } from "./db.js";
import { HttpError } from "./http.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const delegate = (model: string): any => (prisma as any)[model];

export function getEntity(key: string): EntityDef {
  const e = ENTITY_BY_KEY[key];
  if (!e) throw new HttpError(404, `Unknown register "${key}"`);
  return e;
}

/** Prisma relation name for a ref field: "channelId" -> "channel". */
export const relName = (f: FieldDef) => f.name.replace(/Id$/, "");

function coerce(f: FieldDef, raw: unknown): unknown {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") {
    if (f.type === "bool") return false;
    if (f.type === "multiref") return [];
    return null;
  }
  switch (f.type) {
    case "number": {
      const n = Number(raw);
      if (Number.isNaN(n)) throw new HttpError(400, `${f.label} must be a number`);
      return Math.trunc(n);
    }
    case "date": {
      const d = raw instanceof Date ? raw : new Date(String(raw));
      if (Number.isNaN(d.getTime())) throw new HttpError(400, `${f.label} must be a date`);
      return d;
    }
    case "bool":
      return raw === true || raw === "true" || raw === 1 || raw === "1" || String(raw).toLowerCase() === "yes";
    case "ref": {
      const n = Number(raw);
      if (!Number.isInteger(n)) throw new HttpError(400, `${f.label} is invalid`);
      return n;
    }
    case "multiref": {
      const arr = Array.isArray(raw) ? raw : [raw];
      return arr.map((x) => Number(x)).filter((x) => Number.isInteger(x));
    }
    case "select": {
      const s = String(raw).trim();
      if (f.options && !f.options.includes(s)) {
        const hit = f.options.find((o) => o.toLowerCase() === s.toLowerCase());
        if (!hit) throw new HttpError(400, `${f.label} must be one of: ${f.options.join(", ")}`);
        return hit;
      }
      return s;
    }
    case "email": {
      const s = String(raw).trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new HttpError(400, `${f.label} must be a valid email`);
      return s;
    }
    default: {
      const s = String(raw).trim();
      if (s.length > 4000) throw new HttpError(400, `${f.label} is too long`);
      return s;
    }
  }
}

/** Ensure every referenced id exists in the same tenant (prevents cross-tenant linking). */
async function assertSameOrg(orgId: number, f: FieldDef, ids: number[]) {
  if (!ids.length) return;
  const target = getEntity(f.ref!);
  const count = await delegate(target.model).count({ where: { orgId, id: { in: ids } } });
  if (count !== new Set(ids).size) throw new HttpError(400, `${f.label}: one or more selected items were not found`);
}

/** Convert a request body into Prisma create/update data. */
export async function buildData(entity: EntityDef, body: Record<string, unknown>, orgId: number, mode: "create" | "update") {
  const data: Record<string, unknown> = {};
  for (const f of entity.fields) {
    if (!(f.name in body)) {
      if (mode === "create" && f.required) throw new HttpError(400, `${f.label} is required`);
      continue;
    }
    let v = coerce(f, body[f.name]);
    if ((v === null || v === undefined) && f.default !== undefined) v = f.default;
    if (f.required && (v === null || v === undefined)) throw new HttpError(400, `${f.label} is required`);
    if (f.type === "ref") {
      if (v !== null) await assertSameOrg(orgId, f, [v as number]);
      data[relName(f)] = v === null ? (mode === "create" ? undefined : { disconnect: true }) : { connect: { id: v } };
    } else if (f.type === "multiref") {
      const ids = v as number[];
      await assertSameOrg(orgId, f, ids);
      data[f.name] = mode === "create" ? { connect: ids.map((id) => ({ id })) } : { set: ids.map((id) => ({ id })) };
    } else {
      data[f.name] = v;
    }
  }
  if (entity.model === "risk") {
    if (data.status === "RESOLVED") data.resolvedAt = new Date();
    else if (data.status) data.resolvedAt = null;
  }
  if (entity.model === "businessUnit" && mode === "update" && body.id && Number(body.parentId) === Number(body.id)) {
    throw new HttpError(400, "A unit cannot be its own parent");
  }
  return data;
}

/** include clause giving titles for refs and ids/titles for multirefs. */
export function includeFor(entity: EntityDef, detail: boolean) {
  const include: Record<string, unknown> = {};
  for (const f of entity.fields) {
    if (f.type === "ref") {
      const t = getEntity(f.ref!);
      include[relName(f)] = { select: { id: true, [t.titleField]: true } };
    } else if (f.type === "multiref") {
      const t = getEntity(f.ref!);
      include[f.name] = detail ? { select: { id: true, [t.titleField]: true }, where: { archived: false } } : { select: { id: true } };
    }
  }
  return include;
}

/** Flatten a Prisma row into the API shape: refs -> {id,title}, multirefs -> [{id,title}]. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toDto(entity: EntityDef, row: any) {
  const out: Record<string, unknown> = { id: row.id, archived: row.archived, createdAt: row.createdAt, updatedAt: row.updatedAt };
  for (const f of entity.fields) {
    if (f.type === "ref") {
      const r = row[relName(f)];
      const t = getEntity(f.ref!);
      out[f.name] = r ? { id: r.id, title: String(r[t.titleField]) } : null;
    } else if (f.type === "multiref") {
      const t = getEntity(f.ref!);
      out[f.name] = (row[f.name] ?? []).map((r: Record<string, unknown>) => ({ id: r.id, title: r[t.titleField] !== undefined ? String(r[t.titleField]) : undefined }));
    } else {
      out[f.name] = row[f.name];
    }
  }
  if ("resolvedAt" in row) out.resolvedAt = row.resolvedAt;
  return out;
}

export function searchWhere(entity: EntityDef, q?: string) {
  if (!q) return {};
  const textFields = entity.fields.filter((f) => ["text", "textarea", "email"].includes(f.type)).map((f) => f.name);
  if (!textFields.length) return {};
  return { OR: textFields.map((name) => ({ [name]: { contains: q, mode: "insensitive" } })) };
}
