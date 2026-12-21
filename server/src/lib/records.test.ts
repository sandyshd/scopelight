import { afterEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { ENTITY_BY_KEY } from "../../../shared/entities.js";
import { fakeTables } from "../../test/fakeDb.js";
import { HttpError } from "./http.js";
import { createRecord, setArchived, updateRecord, type RecordActor } from "./records.js";

const products = ENTITY_BY_KEY.products;
const actor: RecordActor = { orgId: 7, user: { id: 1, email: "admin@example.com" } as RecordActor["user"], ip: "203.0.113.5" };

describe("records service", () => {
  let restore = () => {};
  afterEach(() => restore());

  /** Fake the product table and the audit log; return the fakes to inspect. */
  function fakeDb(product: Record<string, unknown>) {
    const auditCreate = mock.fn(async (_args: { data: Record<string, unknown> }) => ({}));
    restore = fakeTables({ product, auditLog: { create: auditCreate } });
    return { audits: () => auditCreate.mock.calls.map((c) => c.arguments[0].data) };
  }

  test("createRecord creates the record in the actor's organisation and audits it", async () => {
    const create = mock.fn(async (args: { data: Record<string, unknown> }) => ({ id: 11, archived: false, ...args.data }));
    const db = fakeDb({ create });
    const dto = await createRecord(actor, products, { name: "Tills", vendor: "Acme" });
    assert.deepEqual(create.mock.calls[0].arguments[0].data, { name: "Tills", vendor: "Acme", org: { connect: { id: 7 } } });
    assert.equal(dto.id, 11);
    assert.deepEqual(db.audits(), [
      { orgId: 7, userEmail: "admin@example.com", action: "CREATE", entityType: "Product", entityId: 11, detail: "Tills", ip: "203.0.113.5" },
    ]);
  });

  test("updateRecord refuses a record from another organisation", async () => {
    const findFirst = mock.fn(async () => null);
    const update = mock.fn(async () => ({}));
    const db = fakeDb({ findFirst, update });
    await assert.rejects(updateRecord(actor, products, 3, { name: "X" }), (e) => e instanceof HttpError && e.status === 404);
    assert.deepEqual((findFirst.mock.calls[0] as unknown as { arguments: [{ where: unknown }] }).arguments[0].where, { id: 3, orgId: 7 });
    assert.equal(update.mock.callCount(), 0);
    assert.deepEqual(db.audits(), []);
  });

  test("updateRecord audits which fields changed", async () => {
    const db = fakeDb({
      findFirst: async () => ({ id: 3, name: "Old", vendor: "Acme" }),
      update: async (args: { data: Record<string, unknown> }) => ({ id: 3, archived: false, vendor: "Acme", ...args.data }),
    });
    const dto = await updateRecord(actor, products, 3, { name: "New", vendor: "Acme" });
    assert.equal(dto.name, "New");
    assert.equal(db.audits()[0].detail, "fields: name");
  });

  test("setArchived skips ids from other organisations and audits each change", async () => {
    const updateMany = mock.fn(async (_args: { where: unknown; data: unknown }) => ({ count: 2 }));
    const db = fakeDb({ findMany: async () => [{ id: 1 }, { id: 2 }], updateMany });
    const changed = await setArchived(actor, products, [1, 2, 99], true, "bulk action");
    assert.deepEqual(changed, [1, 2]);
    assert.deepEqual(updateMany.mock.calls[0].arguments[0], { where: { id: { in: [1, 2] }, orgId: 7 }, data: { archived: true } });
    assert.deepEqual(
      db.audits().map((a) => [a.action, a.entityId, a.detail]),
      [
        ["ARCHIVE", 1, "bulk action"],
        ["ARCHIVE", 2, "bulk action"],
      ],
    );
  });

  test("setArchived changes nothing when no id matches", async () => {
    const updateMany = mock.fn(async () => ({ count: 0 }));
    const db = fakeDb({ findMany: async () => [], updateMany });
    assert.deepEqual(await setArchived(actor, products, [99], false), []);
    assert.equal(updateMany.mock.callCount(), 0);
    assert.deepEqual(db.audits(), []);
  });
});
