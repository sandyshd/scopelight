import { ENTITY_BY_KEY, SHARED_BY_KEY, type EntityDef, type FieldDef } from "../../../shared/entities.js";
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

/** A link to one record: a register (ref) or shared data (sharedref). */
export const isSingleRef = (f: FieldDef) => f.type === "ref" || f.type === "sharedref";
/** A link to many records: a register (multiref) or shared data (sharedmultiref). */
export const isMultiRef = (f: FieldDef) => f.type === "multiref" || f.type === "sharedmultiref";
export const isLink = (f: FieldDef) => isSingleRef(f) || isMultiRef(f);

/** What a link field points at. Shared data has no orgId and no archived flag. */
export interface RefTarget {
  key: string;
  model: string;
  label: string;
  plural: string;
  titleField: string;
  shared: boolean;
}

export function refTarget(f: FieldDef): RefTarget {
  if (f.type === "sharedref" || f.type === "sharedmultiref") {
    const s = SHARED_BY_KEY[f.ref!];
    if (!s) throw new Error(`Field ${f.name} links to unknown shared data "${f.ref}"`);
    return { ...s, shared: true };
  }
  return { ...getEntity(f.ref!), shared: false };
}

/** The rows a link field may point at, for lookups by title. */
export const linkableWhere = (t: RefTarget, orgId: number) => (t.shared ? {} : { orgId, archived: false });

export function coerce(f: FieldDef, raw: unknown): unknown {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") {
    if (f.type === "bool") return false;
    if (isMultiRef(f)) return [];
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
    case "ref":
    case "sharedref": {
      const n = Number(raw);
      if (!Number.isInteger(n)) throw new HttpError(400, `${f.label} is invalid`);
      return n;
    }
    case "multiref":
    case "sharedmultiref": {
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

/**
 * Ensure every linked id exists. Register links must be in the same organisation
 * (prevents cross-tenant linking); shared data only has to exist.
 */
async function assertLinkable(orgId: number, f: FieldDef, ids: number[]) {
  if (!ids.length) return;
  const target = refTarget(f);
  const where = target.shared ? { id: { in: ids } } : { orgId, id: { in: ids } };
  const count = await delegate(target.model).count({ where });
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
    if (isSingleRef(f)) {
      if (v !== null) await assertLinkable(orgId, f, [v as number]);
      data[relName(f)] = v === null ? (mode === "create" ? undefined : { disconnect: true }) : { connect: { id: v } };
    } else if (isMultiRef(f)) {
      const ids = v as number[];
      await assertLinkable(orgId, f, ids);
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

/**
 * include clause giving titles for single links and ids/titles for multi links. Lists only
 * need ids for register links (they show a count), but shared data is shown by title.
 */
export function includeFor(entity: EntityDef, detail: boolean) {
  const include: Record<string, unknown> = {};
  for (const f of entity.fields) {
    if (isSingleRef(f)) {
      const t = refTarget(f);
      include[relName(f)] = { select: { id: true, [t.titleField]: true } };
    } else if (isMultiRef(f)) {
      const t = refTarget(f);
      include[f.name] = detail || t.shared
        ? { select: { id: true, [t.titleField]: true }, ...(t.shared ? {} : { where: { archived: false } }) }
        : { select: { id: true } };
    }
  }
  return include;
}

/** Flatten a Prisma row into the API shape: single links -> {id,title}, multi links -> [{id,title}]. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toDto(entity: EntityDef, row: any) {
  const out: Record<string, unknown> = { id: row.id, archived: row.archived, createdAt: row.createdAt, updatedAt: row.updatedAt };
  for (const f of entity.fields) {
    if (isSingleRef(f)) {
      const r = row[relName(f)];
      const t = refTarget(f);
      out[f.name] = r ? { id: r.id, title: String(r[t.titleField]) } : null;
    } else if (isMultiRef(f)) {
      const t = refTarget(f);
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
