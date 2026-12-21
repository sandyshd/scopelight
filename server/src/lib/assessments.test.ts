import { afterEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { responseStatusesFor } from "../../../shared/entities.js";
import { fakeTables } from "../../test/fakeDb.js";
import { HttpError } from "./http.js";
import type { RecordActor } from "./records.js";
import {
  addEvidence, checkAnswer, progressOf, requirementsFor, saveAnswer, setCompleted, startAssessment, type AssessmentDto,
} from "./assessments.js";
import { assessmentWorkbook, exportFileName } from "./assessmentExport.js";

const actor: RecordActor = { orgId: 7, user: { id: 1, email: "lead@example.com", name: "Pat Lead" } as RecordActor["user"], ip: "203.0.113.5" };
const httpError = (status: number, message?: RegExp) => (e: unknown) => e instanceof HttpError && e.status === status && (!message || message.test(e.message));

describe("assessment rules", () => {
  test("only SAQ D and a ROC allow Not Tested", () => {
    for (const t of ["A", "A-EP", "B", "B-IP", "C", "C-VT", "P2PE", "SPoC"]) assert.ok(!responseStatusesFor(t).includes("Not Tested"), t);
    for (const t of ["D-Merchant", "D-Service Provider", "ROC"]) assert.ok(responseStatusesFor(t).includes("Not Tested"), t);
  });

  test("CCW, Not Applicable and Not Tested need an explanation", () => {
    assert.throws(() => checkAnswer("B-IP", "Not Applicable", " "), httpError(400, /Appendix C/));
    assert.throws(() => checkAnswer("B-IP", "In Place with CCW", null), httpError(400, /Appendix B/));
    assert.throws(() => checkAnswer("D-Merchant", "Not Tested", undefined), httpError(400, /Appendix D/));
    checkAnswer("B-IP", "Not Applicable", "We keep no paper records");
    checkAnswer("B-IP", "In Place", null);
    checkAnswer("B-IP", "Not in Place", null);
    checkAnswer("B-IP", null, null);
  });

  test("an answer the assessment type does not allow is refused", () => {
    assert.throws(() => checkAnswer("A", "Not Tested", "Out of scope"), httpError(400, /not an answer SAQ A allows/));
  });

  test("a ROC covers every requirement except service-provider-only ones; an SAQ covers its own", () => {
    assert.deepEqual(requirementsFor("ROC"), { appliesTo: { not: "service provider" } });
    assert.deepEqual(requirementsFor("B-IP"), { saqTypes: { has: "B-IP" } });
  });

  test("progress counts answers by status", () => {
    const p = progressOf(["In Place", null, "In Place", "Not Applicable", null]);
    assert.equal(p.total, 5);
    assert.equal(p.answered, 3);
    assert.equal(p.byStatus["In Place"], 2);
    assert.equal(p.byStatus["Not Applicable"], 1);
    assert.equal(p.byStatus["Not in Place"], 0);
  });
});

describe("assessment service", () => {
  let restore = () => {};
  afterEach(() => restore());
  const auditCreate = () => mock.fn(async (_args: { data: Record<string, unknown> }) => ({}));

  test("startAssessment refuses a channel validated with another SAQ", async () => {
    const create = mock.fn(async () => ({}));
    restore = fakeTables({
      paymentChannel: { findMany: mock.fn(async () => [{ id: 1, name: "Stores", saqType: "B-IP" }, { id: 2, name: "Web shop", saqType: "A" }]) },
      assessment: { create },
    });
    await assert.rejects(startAssessment(actor, { name: "2026", type: "B-IP", channelIds: [1, 2] }), httpError(400, /Web shop validates with SAQ A, not SAQ B-IP/));
    assert.equal(create.mock.callCount(), 0);
  });

  test("startAssessment creates an empty response for each requirement in the SAQ and audits it", async () => {
    const channels = mock.fn(async (_args: { where: Record<string, unknown> }) => [{ id: 1, name: "Stores", saqType: "B-IP" }]);
    const requirements = mock.fn(async (_args: { where: Record<string, unknown> }) => [{ id: 10 }, { id: 11 }, { id: 12 }]);
    const create = mock.fn(async (args: { data: Record<string, unknown> }) => ({ id: 5, name: args.data.name, type: args.data.type }));
    const audits = auditCreate();
    restore = fakeTables({
      paymentChannel: { findMany: channels },
      standard: { findFirst: mock.fn(async () => ({ id: 3 })) },
      requirement: { findMany: requirements },
      assessment: { create },
      auditLog: { create: audits },
    });
    assert.deepEqual(await startAssessment(actor, { name: " SAQ B-IP 2026 ", type: "B-IP", channelIds: [1, 1], periodStart: "2026-01-01", periodEnd: "" }), { id: 5 });
    assert.deepEqual(channels.mock.calls[0].arguments[0].where, { orgId: 7, archived: false, id: { in: [1] } });
    assert.deepEqual(requirements.mock.calls[0].arguments[0].where, { standardId: 3, saqTypes: { has: "B-IP" } });
    const data = create.mock.calls[0].arguments[0].data;
    assert.equal(data.name, "SAQ B-IP 2026");
    assert.deepEqual(data.periodStart, new Date("2026-01-01"));
    assert.equal(data.periodEnd, null);
    assert.deepEqual(data.org, { connect: { id: 7 } });
    assert.deepEqual(data.responses, { create: [{ requirementId: 10 }, { requirementId: 11 }, { requirementId: 12 }] });
    assert.equal(audits.mock.calls[0].arguments[0].data.detail, "SAQ B-IP 2026 (SAQ B-IP, 3 requirements)");
  });

  /** A response to requirement 9.4.1 in an assessment of organisation 7. */
  function fakeResponse(overrides: Record<string, unknown> = {}, assessment: Record<string, unknown> = {}) {
    const row = {
      id: 40, assessmentId: 5, status: null, justification: null, owner: null, dueDate: null, lastTested: null,
      assessment: { type: "B-IP", status: "In progress", archived: false, ...assessment },
      requirement: { number: "9.4.1" },
      ...overrides,
    };
    const findFirst = mock.fn(async (_args: { where: Record<string, unknown> }) => row);
    const update = mock.fn(async (_args: { where: unknown; data: Record<string, unknown> }) => ({}));
    const audits = auditCreate();
    restore = fakeTables({ requirementResponse: { findFirst, update }, auditLog: { create: audits } });
    return { findFirst, update, audits: () => audits.mock.calls.map((c) => c.arguments[0].data.detail) };
  }

  test("saveAnswer only finds responses in the actor's organisation", async () => {
    const db = fakeResponse();
    await saveAnswer(actor, 5, 40, { status: "In Place" });
    assert.deepEqual(db.findFirst.mock.calls[0].arguments[0].where, { id: 40, assessmentId: 5, assessment: { orgId: 7 } });
  });

  test("saveAnswer saves the answer and who gave it, and audits what changed", async () => {
    const db = fakeResponse();
    await saveAnswer(actor, 5, 40, { status: "Not Applicable", justification: "No paper records", owner: "Sam" });
    assert.deepEqual(db.update.mock.calls[0].arguments[0].data, {
      status: "Not Applicable", justification: "No paper records", owner: "Sam", updatedBy: "lead@example.com",
    });
    assert.deepEqual(db.audits(), ["9.4.1: answered Not Applicable, explanation changed, owner changed"]);
  });

  test("saveAnswer checks the explanation the response already has", async () => {
    fakeResponse({ status: "Not Applicable", justification: "No paper records" });
    await saveAnswer(actor, 5, 40, { owner: "Sam" });
    const db = fakeResponse({ status: "Not Applicable", justification: "No paper records" });
    await assert.rejects(saveAnswer(actor, 5, 40, { justification: "" }), httpError(400, /needs an explanation/));
    assert.equal(db.update.mock.callCount(), 0);
  });

  test("saveAnswer refuses changes once the assessment is completed or archived", async () => {
    fakeResponse({}, { status: "Completed" });
    await assert.rejects(saveAnswer(actor, 5, 40, { status: "In Place" }), httpError(409, /Reopen it/));
    fakeResponse({}, { archived: true });
    await assert.rejects(saveAnswer(actor, 5, 40, { status: "In Place" }), httpError(409, /Restore it/));
  });

  test("addEvidence refuses a record from another organisation", async () => {
    fakeResponse();
    const policyFind = mock.fn(async (_args: { where: Record<string, unknown> }) => null);
    const evidenceCreate = mock.fn(async () => ({}));
    const restoreMore = fakeTables({ policy: { findFirst: policyFind }, responseEvidence: { create: evidenceCreate } });
    try {
      await assert.rejects(addEvidence(actor, 5, 40, { entityType: "policies", entityId: 99 }), httpError(400, /Policy not found/));
      assert.deepEqual(policyFind.mock.calls[0].arguments[0].where, { id: 99, orgId: 7 });
      assert.equal(evidenceCreate.mock.callCount(), 0);
    } finally {
      restoreMore();
    }
  });

  test("setCompleted needs every requirement answered", async () => {
    const update = mock.fn(async () => ({}));
    restore = fakeTables({
      assessment: { findFirst: mock.fn(async () => ({ id: 5, name: "2026", status: "In progress", archived: false })), update },
      requirementResponse: { count: mock.fn(async () => 2) },
    });
    await assert.rejects(setCompleted(actor, 5, true), httpError(409, /2 requirements are not answered yet/));
    assert.equal(update.mock.callCount(), 0);
  });
});

describe("assessment export", () => {
  /** A row's cell values, with empty cells as null. */
  const cells = (row: { cellCount: number; getCell: (i: number) => { value: unknown } }) =>
    Array.from({ length: row.cellCount }, (_, i) => row.getCell(i + 1).value ?? null);
  const response = (number: string, status: string | null, justification: string | null = null) => ({
    id: 1, requirementId: 1, number, principal: number.split(".")[0], summary: `Summary of ${number}`, appliesTo: "both", frequency: null, effectiveDate: null,
    status, justification, owner: null, dueDate: null, lastTested: null, updatedBy: null, updatedAt: new Date(0),
    evidence: [{ id: 1, entityType: "policies", entityId: 2, kind: "Policy", title: "Access control policy", missing: false }],
  });
  const assessment = (type: string, statuses: string[]) =>
    ({
      id: 5, name: "SAQ B-IP 2026", type, standard: { id: 1, name: "PCI DSS", version: "4.0.1" }, channels: [{ id: 1, name: "Stores", saqType: type }],
      periodStart: "2026-01-01", periodEnd: "2026-12-31", assessor: null, status: "In progress", completedAt: null, completedBy: null,
      statuses, progress: progressOf(["In Place", "Not Applicable", null]),
      responses: [response("1.2.1", "In Place"), response("9.4.1", "Not Applicable", "No paper records"), response("12.10.1", null)],
    }) as unknown as AssessmentDto;

  test("has a summary, every response and the appendices the SAQ needs", () => {
    const wb = assessmentWorkbook(assessment("B-IP", responseStatusesFor("B-IP")), "Acme", new Date("2026-12-21T10:00:00Z"));
    assert.deepEqual(wb.worksheets.map((w) => w.name), ["Summary", "Responses", "Appendix B - CCW", "Appendix C - Not applicable", "Not in place"]);
    const responses = wb.getWorksheet("Responses")!;
    assert.deepEqual(cells(responses.getRow(3)), ["9.4.1", "9 Restrict physical access", "Summary of 9.4.1", "both", "Not Applicable", "No paper records", "", null, null, "Policy: Access control policy", ""]);
    assert.equal(responses.getRow(4).getCell(5).value, "Not answered");
    assert.deepEqual(cells(wb.getWorksheet("Appendix C - Not applicable")!.getRow(2)), ["9.4.1", "Summary of 9.4.1", "No paper records"]);
    assert.equal(wb.getWorksheet("Appendix B - CCW")!.getRow(2).getCell(1).value, "None");
  });

  test("adds Appendix D when the assessment allows Not Tested", () => {
    const wb = assessmentWorkbook(assessment("D-Merchant", responseStatusesFor("D-Merchant")), "Acme");
    assert.ok(wb.getWorksheet("Appendix D - Not tested"));
  });

  test("names the file after the assessment", () => {
    assert.equal(exportFileName("SAQ B-IP 2026 / stores"), "SAQ-B-IP-2026-stores.xlsx");
    assert.equal(exportFileName("///"), "assessment.xlsx");
  });
});
