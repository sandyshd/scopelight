import { z } from "zod";
import {
  ASSESSMENT_TYPES, ENTITY_BY_KEY, EXPLANATION_FOR, RESPONSE_STATUSES, responseStatusesFor, type ResponseStatus,
} from "../../../shared/entities.js";
import { prisma } from "./db.js";
import { HttpError } from "./http.js";
import { audit } from "./audit.js";
import { delegate } from "./entityData.js";
import { latestStandard } from "./policyRequirements.js";
import type { RecordActor } from "./records.js";

// Assessments: one SAQ or ROC for some of an organisation's payment channels, with an answer
// for each requirement it covers. Every change goes through here, so it is checked and audited
// the same way whether it comes from the screens or, later, from an approved AI proposal.

const AUDIT_TYPE = "Assessment";
/** Evidence can be any register record, or a document attached to one. */
export const DOCUMENTS = "documents";

// ---------- input ----------

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optText = (max: number) => z.preprocess(blankToNull, z.string().trim().max(max).nullable()).optional();
const optDate = z.preprocess(blankToNull, z.coerce.date().nullable()).optional();

const startInput = z.object({
  name: z.string().trim().min(1, "Name the assessment").max(200),
  type: z.enum(ASSESSMENT_TYPES as [string, ...string[]]),
  channelIds: z.array(z.number().int()).min(1, "Choose at least one payment channel").max(200),
  periodStart: optDate,
  periodEnd: optDate,
  assessor: optText(200),
});

const detailsInput = z.object({
  name: z.string().trim().min(1, "Name the assessment").max(200).optional(),
  periodStart: optDate,
  periodEnd: optDate,
  assessor: optText(200),
});

const answerInput = z.object({
  status: z.enum(RESPONSE_STATUSES).nullable().optional(),
  justification: optText(4000),
  owner: optText(200),
  dueDate: optDate,
  lastTested: optDate,
});

const evidenceInput = z.object({ entityType: z.string().min(1).max(50), entityId: z.number().int() });

// ---------- rules ----------

/** The requirements an assessment covers: those in its SAQ, or for a ROC every requirement that applies to merchants. */
export const requirementsFor = (type: string) => (type === "ROC" ? { appliesTo: { not: "service provider" } } : { saqTypes: { has: type } });

export const typeLabel = (type: string) => (type === "ROC" ? "Report on Compliance" : `SAQ ${type}`);

/** Check an answer is allowed for the assessment type and has the explanation it needs. */
export function checkAnswer(type: string, status: string | null | undefined, justification: string | null | undefined) {
  if (!status) return;
  if (!responseStatusesFor(type).includes(status as ResponseStatus)) {
    throw new HttpError(400, `${status} is not an answer ${typeLabel(type)} allows`);
  }
  const appendix = EXPLANATION_FOR[status as ResponseStatus];
  if (appendix && !justification?.trim()) throw new HttpError(400, `${status} needs an explanation (${appendix})`);
}

function checkPeriod(start: Date | null | undefined, end: Date | null | undefined) {
  if (start && end && end < start) throw new HttpError(400, "The assessment period must end after it starts");
}

/** Answers can only change while the assessment is in progress and not archived. */
export function assertEditable(a: { status: string; archived: boolean }) {
  if (a.archived) throw new HttpError(409, "This assessment is archived. Restore it to make changes.");
  if (a.status === "Completed") throw new HttpError(409, "This assessment is completed. Reopen it to change answers.");
}

export interface Progress {
  total: number;
  answered: number;
  byStatus: Record<ResponseStatus, number>;
}

export function progressOf(statuses: (string | null)[]): Progress {
  const byStatus = Object.fromEntries(RESPONSE_STATUSES.map((s) => [s, 0])) as Record<ResponseStatus, number>;
  for (const s of statuses) if (s && s in byStatus) byStatus[s as ResponseStatus]++;
  return { total: statuses.length, answered: statuses.filter(Boolean).length, byStatus };
}

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

// ---------- reading ----------

async function findAssessment(orgId: number, id: number) {
  const a = Number.isInteger(id) ? await prisma.assessment.findFirst({ where: { id, orgId } }) : null;
  if (!a) throw new HttpError(404, "Assessment not found");
  return a;
}

export interface EvidenceDto {
  id: number;
  entityType: string;
  entityId: number;
  kind: string;
  title: string;
  missing: boolean;
}

/** Titles for evidence links. A link whose record or document has gone is marked missing. */
export async function describeEvidence(orgId: number, items: { id: number; entityType: string; entityId: number }[]): Promise<EvidenceDto[]> {
  const titles = new Map<string, string>();
  const byType = new Map<string, number[]>();
  for (const e of items) byType.set(e.entityType, [...(byType.get(e.entityType) ?? []), e.entityId]);
  for (const [type, ids] of byType) {
    if (type === DOCUMENTS) {
      const docs = await prisma.document.findMany({ where: { orgId, id: { in: ids } }, select: { id: true, fileName: true } });
      for (const d of docs) titles.set(`${type}:${d.id}`, d.fileName);
      continue;
    }
    const e = ENTITY_BY_KEY[type];
    if (!e) continue;
    const rows: Record<string, unknown>[] = await delegate(e.model).findMany({ where: { orgId, id: { in: ids } }, select: { id: true, [e.titleField]: true } });
    for (const r of rows) titles.set(`${type}:${r.id}`, String(r[e.titleField] ?? `#${r.id}`));
  }
  return items.map((e) => {
    const title = titles.get(`${e.entityType}:${e.entityId}`);
    const kind = e.entityType === DOCUMENTS ? "Document" : (ENTITY_BY_KEY[e.entityType]?.label ?? e.entityType);
    return { id: e.id, entityType: e.entityType, entityId: e.entityId, kind, title: title ?? `Deleted ${kind.toLowerCase()} #${e.entityId}`, missing: title === undefined };
  });
}

export async function listAssessments(orgId: number, archived = false) {
  const rows = await prisma.assessment.findMany({
    where: { orgId, archived },
    orderBy: { createdAt: "desc" },
    include: { channels: { select: { id: true, name: true } }, standard: { select: { name: true, version: true } } },
  });
  const counts = rows.length
    ? await prisma.requirementResponse.groupBy({ by: ["assessmentId", "status"], where: { assessmentId: { in: rows.map((r) => r.id) } }, _count: { _all: true } })
    : [];
  return rows.map((a) => {
    const statuses = counts.filter((c) => c.assessmentId === a.id).flatMap((c) => Array<string | null>(c._count._all).fill(c.status));
    return {
      id: a.id, name: a.name, type: a.type, standard: a.standard, channels: a.channels, periodStart: day(a.periodStart), periodEnd: day(a.periodEnd),
      assessor: a.assessor, status: a.status, completedAt: a.completedAt, archived: a.archived, createdAt: a.createdAt, updatedAt: a.updatedAt,
      progress: progressOf(statuses),
    };
  });
}

export async function getAssessment(orgId: number, id: number) {
  await findAssessment(orgId, id);
  const a = (await prisma.assessment.findFirst({
    where: { id, orgId },
    include: {
      channels: { select: { id: true, name: true, saqType: true } },
      standard: { select: { id: true, name: true, version: true } },
      responses: {
        orderBy: { requirement: { position: "asc" } },
        include: {
          requirement: { select: { number: true, principal: true, summary: true, appliesTo: true, frequency: true, effectiveDate: true } },
          evidence: { orderBy: { createdAt: "asc" }, select: { id: true, entityType: true, entityId: true } },
        },
      },
    },
  }))!;
  const evidence = await describeEvidence(orgId, a.responses.flatMap((r) => r.evidence));
  const evidenceById = new Map(evidence.map((e) => [e.id, e]));
  const { responses, ...rest } = a;
  return {
    ...rest,
    periodStart: day(a.periodStart),
    periodEnd: day(a.periodEnd),
    statuses: responseStatusesFor(a.type),
    progress: progressOf(responses.map((r) => r.status)),
    responses: responses.map((r) => ({
      id: r.id,
      requirementId: r.requirementId,
      ...r.requirement,
      effectiveDate: day(r.requirement.effectiveDate),
      status: r.status,
      justification: r.justification,
      owner: r.owner,
      dueDate: day(r.dueDate),
      lastTested: day(r.lastTested),
      updatedBy: r.updatedBy,
      updatedAt: r.updatedAt,
      evidence: r.evidence.map((e) => evidenceById.get(e.id)!),
    })),
  };
}

export type AssessmentDto = Awaited<ReturnType<typeof getAssessment>>;

// ---------- changes ----------

/** Start an assessment for channels that share its SAQ type, with an empty answer for each requirement. */
export async function startAssessment(actor: RecordActor, body: unknown) {
  const input = startInput.parse(body);
  checkPeriod(input.periodStart, input.periodEnd);
  const ids = [...new Set(input.channelIds)];
  const channels = await prisma.paymentChannel.findMany({ where: { orgId: actor.orgId, archived: false, id: { in: ids } }, select: { id: true, name: true, saqType: true } });
  if (channels.length !== ids.length) throw new HttpError(400, "Payment channels: one or more selected channels were not found");
  if (input.type !== "ROC") {
    const other = channels.find((c) => c.saqType !== input.type);
    if (other) throw new HttpError(400, `${other.name} validates with ${other.saqType ? `SAQ ${other.saqType}` : "no SAQ type"}, not SAQ ${input.type}`);
  }
  const standard = await latestStandard();
  if (!standard) throw new HttpError(409, "The PCI DSS requirement list has not been loaded yet");
  const requirements = await prisma.requirement.findMany({ where: { standardId: standard.id, ...requirementsFor(input.type) }, select: { id: true } });
  if (!requirements.length) throw new HttpError(409, `No requirements are listed for ${typeLabel(input.type)}`);

  const a = await prisma.assessment.create({
    data: {
      org: { connect: { id: actor.orgId } },
      standard: { connect: { id: standard.id } },
      name: input.name,
      type: input.type,
      periodStart: input.periodStart ?? null,
      periodEnd: input.periodEnd ?? null,
      assessor: input.assessor ?? null,
      channels: { connect: ids.map((id) => ({ id })) },
      responses: { create: requirements.map((r) => ({ requirementId: r.id })) },
    },
  });
  await audit(actor, "CREATE", AUDIT_TYPE, a.id, `${a.name} (${typeLabel(a.type)}, ${requirements.length} requirements)`);
  return { id: a.id };
}

/** Change an assessment's name, period or assessor. */
export async function updateDetails(actor: RecordActor, id: number, body: unknown) {
  const a = await findAssessment(actor.orgId, id);
  if (a.archived) throw new HttpError(409, "This assessment is archived. Restore it to make changes.");
  const input = detailsInput.parse(body);
  const data = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
  checkPeriod(data.periodStart === undefined ? a.periodStart : (data.periodStart as Date | null), data.periodEnd === undefined ? a.periodEnd : (data.periodEnd as Date | null));
  await prisma.assessment.update({ where: { id }, data });
  await audit(actor, "UPDATE", AUDIT_TYPE, id, `fields: ${Object.keys(data).join(", ")}`);
}

/** Mark an assessment completed (every requirement answered) or reopen it. */
export async function setCompleted(actor: RecordActor, id: number, completed: boolean) {
  const a = await findAssessment(actor.orgId, id);
  if (a.archived) throw new HttpError(409, "This assessment is archived. Restore it to make changes.");
  if (completed) {
    if (a.status === "Completed") return;
    const open = await prisma.requirementResponse.count({ where: { assessmentId: id, status: null } });
    if (open) throw new HttpError(409, `${open} ${open === 1 ? "requirement is" : "requirements are"} not answered yet`);
    await prisma.assessment.update({ where: { id }, data: { status: "Completed", completedAt: new Date(), completedBy: actor.user?.name ?? actor.user?.email ?? null } });
    await audit(actor, "COMPLETE", AUDIT_TYPE, id, a.name);
  } else {
    if (a.status !== "Completed") return;
    await prisma.assessment.update({ where: { id }, data: { status: "In progress", completedAt: null, completedBy: null } });
    await audit(actor, "REOPEN", AUDIT_TYPE, id, a.name);
  }
}

export async function setAssessmentArchived(actor: RecordActor, id: number, archived: boolean) {
  const a = await findAssessment(actor.orgId, id);
  if (a.archived === archived) return;
  await prisma.assessment.update({ where: { id }, data: { archived } });
  await audit(actor, archived ? "ARCHIVE" : "RESTORE", AUDIT_TYPE, id, a.name);
}

/** The response, checked to belong to an assessment of the actor's organisation that can be changed. */
async function editableResponse(actor: RecordActor, assessmentId: number, responseId: number) {
  const r = Number.isInteger(responseId)
    ? await prisma.requirementResponse.findFirst({
        where: { id: responseId, assessmentId, assessment: { orgId: actor.orgId } },
        include: { assessment: { select: { type: true, status: true, archived: true } }, requirement: { select: { number: true } } },
      })
    : null;
  if (!r) throw new HttpError(404, "Response not found");
  assertEditable(r.assessment);
  return r;
}

const ANSWER_LABEL: Record<string, string> = { justification: "explanation", owner: "owner", dueDate: "due date", lastTested: "last tested" };

/** Save the answer to one requirement. Fields left out keep their current value. */
export async function saveAnswer(actor: RecordActor, assessmentId: number, responseId: number, body: unknown) {
  const r = await editableResponse(actor, assessmentId, responseId);
  const input = answerInput.parse(body); // a field left out is undefined, which Prisma leaves unchanged
  const status = input.status === undefined ? r.status : input.status;
  const justification = input.justification === undefined ? r.justification : input.justification;
  checkAnswer(r.assessment.type, status, justification);
  await prisma.requirementResponse.update({ where: { id: r.id }, data: { ...input, updatedBy: actor.user?.email ?? null } });

  const changes: string[] = [];
  if (input.status !== undefined && input.status !== r.status) changes.push(input.status ? `answered ${input.status}` : "answer cleared");
  for (const [k, label] of Object.entries(ANSWER_LABEL)) {
    const after = input[k as keyof typeof input];
    if (after !== undefined && JSON.stringify(r[k as keyof typeof r] ?? null) !== JSON.stringify(after)) changes.push(`${label} changed`);
  }
  if (changes.length) await audit(actor, "UPDATE", AUDIT_TYPE, assessmentId, `${r.requirement.number}: ${changes.join(", ")}`);
}

/** Link a record or document to a response as evidence. */
export async function addEvidence(actor: RecordActor, assessmentId: number, responseId: number, body: unknown) {
  const r = await editableResponse(actor, assessmentId, responseId);
  const { entityType, entityId } = evidenceInput.parse(body);
  if (entityType === DOCUMENTS) {
    const doc = await prisma.document.findFirst({ where: { id: entityId, orgId: actor.orgId }, select: { id: true } });
    if (!doc) throw new HttpError(400, "Document not found");
  } else {
    const e = ENTITY_BY_KEY[entityType];
    if (!e) throw new HttpError(400, `Unknown register "${entityType}"`);
    const rec = await delegate(e.model).findFirst({ where: { id: entityId, orgId: actor.orgId }, select: { id: true } });
    if (!rec) throw new HttpError(400, `${e.label} not found`);
  }
  const exists = await prisma.responseEvidence.findFirst({ where: { responseId: r.id, entityType, entityId } });
  if (exists) throw new HttpError(409, "That evidence is already linked to this requirement");
  const ev = await prisma.responseEvidence.create({ data: { orgId: actor.orgId, responseId: r.id, entityType, entityId, addedBy: actor.user?.email ?? null } });
  const [dto] = await describeEvidence(actor.orgId, [ev]);
  await audit(actor, "UPDATE", AUDIT_TYPE, assessmentId, `${r.requirement.number}: evidence added: ${dto.title}`);
  return dto;
}

export async function removeEvidence(actor: RecordActor, assessmentId: number, responseId: number, evidenceId: number) {
  const r = await editableResponse(actor, assessmentId, responseId);
  const ev = Number.isInteger(evidenceId) ? await prisma.responseEvidence.findFirst({ where: { id: evidenceId, responseId: r.id } }) : null;
  if (!ev) throw new HttpError(404, "Evidence not found");
  const [dto] = await describeEvidence(actor.orgId, [ev]);
  await prisma.responseEvidence.delete({ where: { id: ev.id } });
  await audit(actor, "UPDATE", AUDIT_TYPE, assessmentId, `${r.requirement.number}: evidence removed: ${dto.title}`);
}

/** Drop evidence links to a record or document that is being deleted. */
export const forgetEvidence = (orgId: number, entityType: string, entityId: number) =>
  prisma.responseEvidence.deleteMany({ where: { orgId, entityType, entityId } });
