import { afterEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { fakeTables } from "../../test/fakeDb.js";
import { linkPolicyRequirements, matchRequirements } from "./policyRequirements.js";

const REQS = ["7.1.1", "7.1.2", "8.1.1", "8.2.1", "9.5.1", "9.5.1.1", "12.1.1", "12.1.2", "12.10.1", "A2.1.1"].map((number, i) => ({ id: i + 1, number }));
const numbers = (text: string) => matchRequirements(text, REQS).numbers;

describe("matchRequirements", () => {
  test("a section number means every requirement under it", () => {
    assert.deepEqual(numbers("7.1, 8.1"), ["7.1.1", "7.1.2", "8.1.1"]);
    assert.deepEqual(numbers("9.5"), ["9.5.1", "9.5.1.1"]);
  });

  test("12.1 does not take in 12.10", () => {
    assert.deepEqual(numbers("12.1"), ["12.1.1", "12.1.2"]);
    assert.deepEqual(numbers("12.10"), ["12.10.1"]);
  });

  test("an exact number matches only that requirement", () => {
    assert.deepEqual(numbers("9.5.1"), ["9.5.1"]);
  });

  test("reads common ways of writing numbers", () => {
    assert.deepEqual(numbers("Req 12.1"), ["12.1.1", "12.1.2"]);
    assert.deepEqual(numbers("PCI DSS Requirement 8.2.1; requirements 7.1.2 and a2.1.1."), ["7.1.2", "8.2.1", "A2.1.1"]);
  });

  test("returns ids in requirement order, without repeats", () => {
    assert.deepEqual(matchRequirements("8.1, 7.1.2, 7.1", REQS).ids, [1, 2, 3]);
  });

  test("keeps the text that matches nothing", () => {
    const m = matchRequirements("Requirement 12, 7.1.1, ISO 27001 A.5, 3.9", REQS);
    assert.deepEqual(m.numbers, ["7.1.1"]);
    assert.deepEqual(m.unmatched, ["Requirement 12", "ISO 27001 A.5", "3.9"]);
  });
});

describe("linkPolicyRequirements", () => {
  let restore = () => {};
  afterEach(() => restore());

  function fakeDb(policies: Record<string, unknown>[], standard: { id: number } | null) {
    const update = mock.fn(async (_args: { where: { id: number }; data: Record<string, unknown> }) => ({}));
    const auditCreate = mock.fn(async (_args: { data: Record<string, unknown> }) => ({}));
    restore = fakeTables({
      policy: { findMany: mock.fn(async () => policies), update },
      standard: { findFirst: mock.fn(async () => standard) },
      requirement: { findMany: mock.fn(async () => REQS) },
      auditLog: { create: auditCreate },
    });
    return { update, audits: () => auditCreate.mock.calls.map((c) => c.arguments[0].data) };
  }

  test("links the matches, keeps the rest in the description, clears the text and audits it", async () => {
    const db = fakeDb([{ id: 3, orgId: 7, pciRequirement: " 12.1, Requirement 12 ", description: "Our policy." }], { id: 1 });
    assert.equal(await linkPolicyRequirements(), 1);
    assert.deepEqual(db.update.mock.calls[0].arguments[0], {
      where: { id: 3 },
      data: {
        pciRequirement: null,
        description: "Our policy.\n\nPCI DSS requirements that did not match the requirement list: Requirement 12",
        requirements: { connect: [{ id: 7 }, { id: 8 }] },
      },
    });
    assert.deepEqual(db.audits(), [
      { orgId: 7, userEmail: null, action: "UPDATE", entityType: "Policy", entityId: 3, detail: 'PCI DSS requirement "12.1, Requirement 12" converted: linked to 12.1.1, 12.1.2', ip: undefined },
    ]);
  });

  test("leaves policies alone until the requirement list is loaded", async () => {
    const db = fakeDb([{ id: 3, orgId: 7, pciRequirement: "12.1", description: null }], null);
    assert.equal(await linkPolicyRequirements(), 0);
    assert.equal(db.update.mock.callCount(), 0);
  });
});
