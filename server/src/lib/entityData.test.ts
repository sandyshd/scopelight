import { afterEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { ENTITY_BY_KEY, type EntityDef } from "../../../shared/entities.js";
import { fakeTables } from "../../test/fakeDb.js";
import { buildData, coerce, includeFor, refTarget, toDto } from "./entityData.js";
import { HttpError } from "./http.js";

// A register with one field of each kind the tests need. Links point at real registers
// (locations) and at shared data (requirements).
const widget: EntityDef = {
  key: "widgets",
  model: "widget",
  label: "Widget",
  plural: "Widgets",
  group: "Registers",
  titleField: "name",
  description: "",
  legacy: "",
  fields: [
    { name: "name", label: "Name", type: "text", required: true },
    { name: "status", label: "Status", type: "select", options: ["Draft", "Approved"], default: "Draft" },
    { name: "count", label: "Count", type: "number" },
    { name: "locationId", label: "Location", type: "ref", ref: "locations" },
    { name: "locations", label: "Locations", type: "multiref", ref: "locations" },
    { name: "requirementId", label: "Requirement", type: "sharedref", ref: "requirements" },
    { name: "requirements", label: "Requirements", type: "sharedmultiref", ref: "requirements" },
  ],
};
const field = (name: string) => widget.fields.find((f) => f.name === name)!;

/** Assert that fn fails with a 400 whose message matches. */
function rejects400(message: RegExp) {
  return (err: unknown) => err instanceof HttpError && err.status === 400 && message.test(err.message);
}

describe("coerce", () => {
  test("numbers are truncated to whole numbers", () => {
    assert.equal(coerce(field("count"), "12.9"), 12);
    assert.equal(coerce(field("count"), 3), 3);
    assert.throws(() => coerce(field("count"), "abc"), rejects400(/Count must be a number/));
  });

  test("dates are parsed", () => {
    const f = { name: "d", label: "Due", type: "date" as const };
    assert.deepEqual(coerce(f, "2026-03-01"), new Date("2026-03-01"));
    assert.throws(() => coerce(f, "not a date"), rejects400(/Due must be a date/));
  });

  test("booleans accept the usual spellings of yes", () => {
    const f = { name: "b", label: "Active", type: "bool" as const };
    for (const yes of [true, "true", 1, "1", "Yes", "yes"]) assert.equal(coerce(f, yes), true, String(yes));
    for (const no of [false, "false", 0, "no", "anything"]) assert.equal(coerce(f, no), false, String(no));
  });

  test("blank values become the field's empty value", () => {
    assert.equal(coerce(field("name"), ""), null);
    assert.equal(coerce(field("name"), null), null);
    assert.equal(coerce({ name: "b", label: "B", type: "bool" }, ""), false);
    assert.deepEqual(coerce(field("locations"), ""), []);
    assert.deepEqual(coerce(field("requirements"), null), []);
    assert.equal(coerce(field("name"), undefined), undefined);
  });

  test("select values match options regardless of case", () => {
    assert.equal(coerce(field("status"), "approved"), "Approved");
    assert.equal(coerce(field("status"), " Draft "), "Draft");
    assert.throws(() => coerce(field("status"), "Gone"), rejects400(/Status must be one of: Draft, Approved/));
  });

  test("emails are trimmed and checked", () => {
    const f = { name: "e", label: "Email", type: "email" as const };
    assert.equal(coerce(f, "  a@b.co "), "a@b.co");
    assert.throws(() => coerce(f, "not-an-email"), rejects400(/Email must be a valid email/));
  });

  test("text is trimmed and limited to 4000 characters", () => {
    assert.equal(coerce(field("name"), "  Till 1 "), "Till 1");
    assert.equal((coerce(field("name"), "x".repeat(4000)) as string).length, 4000);
    assert.throws(() => coerce(field("name"), "x".repeat(4001)), rejects400(/Name is too long/));
  });

  test("single links need a whole-number id", () => {
    assert.equal(coerce(field("locationId"), "5"), 5);
    assert.equal(coerce(field("requirementId"), 9), 9);
    assert.throws(() => coerce(field("locationId"), "x"), rejects400(/Location is invalid/));
    assert.throws(() => coerce(field("requirementId"), "1.5"), rejects400(/Requirement is invalid/));
  });

  test("multi links keep whole-number ids and drop the rest", () => {
    assert.deepEqual(coerce(field("locations"), ["1", "x", 2]), [1, 2]);
    assert.deepEqual(coerce(field("requirements"), 3), [3]);
  });
});

describe("buildData", () => {
  let restore = () => {};
  afterEach(() => restore());

  /** Fake count() on a table and record the where clauses it was called with. */
  function fakeCount(table: string, result: number) {
    const count = mock.fn(async (_args: { where: Record<string, unknown> }) => result);
    restore = fakeTables({ [table]: { count } });
    return count;
  }

  test("required fields must be present on create", async () => {
    await assert.rejects(buildData(widget, {}, 1, "create"), rejects400(/Name is required/));
    await assert.rejects(buildData(widget, { name: "" }, 1, "create"), rejects400(/Name is required/));
  });

  test("updates only touch the fields sent", async () => {
    assert.deepEqual(await buildData(widget, { status: "approved" }, 1, "update"), { status: "Approved" });
  });

  test("blank fields with a default get the default", async () => {
    assert.deepEqual(await buildData(widget, { name: "W", status: "" }, 1, "create"), { name: "W", status: "Draft" });
  });

  test("a register link must be in the same organisation", async () => {
    const count = fakeCount("location", 1);
    const data = await buildData(widget, { name: "W", locationId: "5" }, 7, "create");
    assert.deepEqual(data.location, { connect: { id: 5 } });
    assert.deepEqual(count.mock.calls[0].arguments[0].where, { orgId: 7, id: { in: [5] } });
  });

  test("a register link to another organisation's record is refused", async () => {
    fakeCount("location", 0);
    await assert.rejects(buildData(widget, { name: "W", locationId: 5 }, 7, "create"), rejects400(/Location: one or more selected items were not found/));
  });

  test("clearing a single link disconnects it on update and is left out on create", async () => {
    assert.deepEqual((await buildData(widget, { locationId: "" }, 1, "update")).location, { disconnect: true });
    assert.equal((await buildData(widget, { name: "W", locationId: "" }, 1, "create")).location, undefined);
  });

  test("multi links connect on create and replace the set on update", async () => {
    fakeCount("location", 2);
    assert.deepEqual((await buildData(widget, { name: "W", locations: [1, 2] }, 1, "create")).locations, { connect: [{ id: 1 }, { id: 2 }] });
    assert.deepEqual((await buildData(widget, { locations: [1, 2] }, 1, "update")).locations, { set: [{ id: 1 }, { id: 2 }] });
  });

  test("repeated ids in a multi link count once", async () => {
    fakeCount("location", 1);
    assert.deepEqual((await buildData(widget, { locations: [4, 4] }, 1, "update")).locations, { set: [{ id: 4 }, { id: 4 }] });
  });

  test("a shared-data link checks that the row exists, not the organisation", async () => {
    const count = fakeCount("requirement", 1);
    const data = await buildData(widget, { name: "W", requirementId: 9 }, 7, "create");
    assert.deepEqual(data.requirement, { connect: { id: 9 } });
    assert.deepEqual(count.mock.calls[0].arguments[0].where, { id: { in: [9] } });
  });

  test("a shared-data link to a missing row is refused", async () => {
    fakeCount("requirement", 0);
    await assert.rejects(buildData(widget, { requirementId: 9 }, 7, "update"), rejects400(/Requirement: one or more selected items were not found/));
  });

  test("shared-data multi links replace the set on update", async () => {
    const count = fakeCount("requirement", 2);
    assert.deepEqual((await buildData(widget, { requirements: [3, 4] }, 7, "update")).requirements, { set: [{ id: 3 }, { id: 4 }] });
    assert.deepEqual(count.mock.calls[0].arguments[0].where, { id: { in: [3, 4] } });
  });

  test("resolving a risk records when, and reopening clears it", async () => {
    const risk = ENTITY_BY_KEY.risks;
    const resolved = await buildData(risk, { status: "RESOLVED" }, 1, "update");
    assert.ok(resolved.resolvedAt instanceof Date);
    assert.equal((await buildData(risk, { status: "OPEN" }, 1, "update")).resolvedAt, null);
  });

  test("a PCI unit cannot be its own parent", async () => {
    fakeCount("businessUnit", 1);
    await assert.rejects(buildData(ENTITY_BY_KEY["business-units"], { id: 3, parentId: "3" }, 1, "update"), rejects400(/cannot be its own parent/));
  });
});

describe("shared-data links in queries and responses", () => {
  test("refTarget resolves registers and shared data", () => {
    assert.deepEqual(
      { model: refTarget(field("locationId")).model, shared: refTarget(field("locationId")).shared },
      { model: "location", shared: false },
    );
    assert.deepEqual(
      { model: refTarget(field("requirements")).model, shared: refTarget(field("requirements")).shared },
      { model: "requirement", shared: true },
    );
    assert.throws(() => refTarget({ name: "x", label: "X", type: "sharedref", ref: "nope" }), /unknown shared data "nope"/);
  });

  test("includeFor selects titles, and hides archived rows only for registers", () => {
    const include = includeFor(widget, true);
    assert.deepEqual(include.location, { select: { id: true, name: true } });
    assert.deepEqual(include.requirement, { select: { id: true, number: true } });
    assert.deepEqual(include.locations, { select: { id: true, name: true }, where: { archived: false } });
    assert.deepEqual(include.requirements, { select: { id: true, number: true } });
    // Lists count register links, but show shared data by title
    assert.deepEqual(includeFor(widget, false).locations, { select: { id: true } });
    assert.deepEqual(includeFor(widget, false).requirements, { select: { id: true, number: true } });
  });

  test("toDto turns links into ids and titles", () => {
    const row = {
      id: 1,
      archived: false,
      createdAt: new Date(0),
      updatedAt: new Date(0),
      name: "W",
      status: "Draft",
      count: null,
      location: { id: 5, name: "Store 1" },
      locations: [{ id: 5, name: "Store 1" }],
      requirement: { id: 9, number: "1.2.3" },
      requirements: [{ id: 9, number: "1.2.3" }, { id: 10 }],
    };
    const dto = toDto(widget, row);
    assert.deepEqual(dto.locationId, { id: 5, title: "Store 1" });
    assert.deepEqual(dto.requirementId, { id: 9, title: "1.2.3" });
    assert.deepEqual(dto.requirements, [{ id: 9, title: "1.2.3" }, { id: 10, title: undefined }]);
    assert.equal(toDto(widget, { ...row, requirement: null }).requirementId, null);
  });
});
