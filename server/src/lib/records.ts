import type { Request } from "express";
import type { EntityDef } from "../../../shared/entities.js";
import { audit, type AuditActor } from "./audit.js";
import { HttpError } from "./http.js";
import { buildData, delegate, includeFor, toDto } from "./entityData.js";

// Create, update, archive and restore for every register. The register routes use
// these, and so will anything else that changes records on a person's behalf (such
// as approving an AI proposal), so every change is validated and audited the same way.

/** The person making the change and the organisation they act on. */
export type RecordActor = AuditActor & { orgId: number };

export const actorOf = (req: Request): RecordActor => ({ orgId: req.orgId!, user: req.user, ip: req.ip });

export async function createRecord(actor: RecordActor, e: EntityDef, body: Record<string, unknown>) {
  const data = await buildData(e, body, actor.orgId, "create");
  const row = await delegate(e.model).create({ data: { ...data, org: { connect: { id: actor.orgId } } }, include: includeFor(e, true) });
  await audit(actor, "CREATE", e.label, row.id, String(row[e.titleField]));
  return toDto(e, row);
}

export async function updateRecord(actor: RecordActor, e: EntityDef, id: number, body: Record<string, unknown>) {
  const existing = await delegate(e.model).findFirst({ where: { id, orgId: actor.orgId } });
  if (!existing) throw new HttpError(404, `${e.label} not found`);
  const data = await buildData(e, { ...body, id }, actor.orgId, "update");
  const row = await delegate(e.model).update({ where: { id }, data, include: includeFor(e, true) });
  const changed = Object.keys(data).filter((k) => JSON.stringify(existing[k]) !== JSON.stringify(data[k]));
  await audit(actor, "UPDATE", e.label, id, `fields: ${changed.join(", ")}`);
  return toDto(e, row);
}

/**
 * Archive or restore records. Ids that aren't in the actor's organisation are
 * skipped. Returns the ids that were changed.
 */
export async function setArchived(actor: RecordActor, e: EntityDef, ids: number[], archived: boolean, detail?: string) {
  const found: { id: number }[] = await delegate(e.model).findMany({ where: { id: { in: ids }, orgId: actor.orgId }, select: { id: true } });
  const hit = found.map((r) => r.id);
  if (!hit.length) return hit;
  await delegate(e.model).updateMany({ where: { id: { in: hit }, orgId: actor.orgId }, data: { archived } });
  for (const id of hit) await audit(actor, archived ? "ARCHIVE" : "RESTORE", e.label, id, detail);
  return hit;
}
