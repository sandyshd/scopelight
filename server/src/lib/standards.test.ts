import { afterEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fakeTables } from "../../test/fakeDb.js";
import { compareRequirementNumbers, loadStandardFile, parseStandardFile, standardFiles } from "./standards.js";

/** A small, made-up data file: the numbers are real, the rest is test data. */
function sample(requirements: object[] = []) {
  return {
    name: "PCI DSS",
    version: "4.0.1",
    published: "2024-06",
    sources: [{ title: "Test fixture" }],
    requirements: requirements.length
      ? requirements
      : [
          { number: "1.2.10", summary: "Ten", appliesTo: "both", saqs: ["D-Merchant", "D-Service Provider"] },
          { number: "A1.1.1", summary: "Appendix", appliesTo: "service provider", saqs: ["D-Service Provider"] },
          { number: "1.2.9", summary: "Nine", appliesTo: "both", saqs: ["B-IP"], milestone: 2, effectiveDate: "2025-03-31", frequency: "Every six months" },
          { number: "12.10.7", summary: "Twelve", appliesTo: "merchant", saqs: ["A", "SPoC"] },
        ],
  };
}

describe("compareRequirementNumbers", () => {
  test("orders numbers part by part, as numbers", () => {
    const shuffled = ["A1.1.1", "1.2.10", "12.10.7", "1.2.9", "2.1.1", "10.1.1", "1.2", "A2.1.1", "1.10.1"];
    assert.deepEqual(shuffled.sort(compareRequirementNumbers), ["1.2", "1.2.9", "1.2.10", "1.10.1", "2.1.1", "10.1.1", "12.10.7", "A1.1.1", "A2.1.1"]);
  });
});

describe("parseStandardFile", () => {
  test("puts requirements in the standard's order and works out the principal requirement", () => {
    const std = parseStandardFile(sample());
    assert.deepEqual(
      std.requirements.map((r) => [r.position, r.number, r.principal]),
      [
        [1, "1.2.9", "1"],
        [2, "1.2.10", "1"],
        [3, "12.10.7", "12"],
        [4, "A1.1.1", "A1"],
      ],
    );
  });

  test("fills in defaults for optional fields", () => {
    const r = parseStandardFile(sample()).requirements.find((x) => x.number === "1.2.10")!;
    assert.deepEqual([r.frequency, r.effectiveDate, r.milestone], [null, null, null]);
  });

  test("rejects malformed requirement numbers, unknown SAQs and unknown fields", () => {
    assert.throws(() => parseStandardFile(sample([{ number: "13.1.1", summary: "x", appliesTo: "both" }])), /must look like 1.2.9/);
    assert.throws(() => parseStandardFile(sample([{ number: "1.02.1", summary: "x", appliesTo: "both" }])), /must look like 1.2.9/);
    assert.throws(() => parseStandardFile(sample([{ number: "1.1.1", summary: "x", appliesTo: "both", saqs: ["E"] }])), /saqs/);
    assert.throws(() => parseStandardFile(sample([{ number: "1.1.1", summary: "x", appliesTo: "both", text: "copied" }])), /text/);
  });

  test("rejects a requirement listed twice", () => {
    const r = { number: "1.1.1", summary: "x", appliesTo: "both" };
    assert.throws(() => parseStandardFile(sample([r, r])), /1\.1\.1: listed more than once/);
  });

  test("keeps service-provider requirements out of merchant SAQs, and the reverse", () => {
    assert.throws(
      () => parseStandardFile(sample([{ number: "A1.1.1", summary: "x", appliesTo: "service provider", saqs: ["D-Merchant"] }])),
      /only SAQ D-Service Provider can include it/,
    );
    assert.throws(
      () => parseStandardFile(sample([{ number: "1.1.1", summary: "x", appliesTo: "merchant", saqs: ["D-Service Provider"] }])),
      /SAQ D-Service Provider cannot include it/,
    );
  });
});

describe("loadStandardFile", () => {
  let restore = () => {};
  let dir = "";
  afterEach(() => {
    restore();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  function writeSample() {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "standards-"));
    const file = path.join(dir, "pci-dss-4.0.1.json");
    fs.writeFileSync(file, JSON.stringify(sample()));
    fs.writeFileSync(path.join(dir, "pci-dss-4.0.1.rules.json"), "{}");
    return file;
  }

  /** Fake the two tables; the transaction runs its callback against the same fakes. */
  function fakeDb(storedHash: string | null, answered: string[] = []) {
    const requirement = {
      findMany: mock.fn(async (_args: { where: unknown }) => answered.map((number) => ({ number }))),
      deleteMany: mock.fn(async (_args: { where: unknown }) => ({ count: 1 })),
      upsert: mock.fn(async (_args: { where: unknown; create: Record<string, unknown>; update: Record<string, unknown> }) => ({})),
    };
    const standard = {
      findUnique: mock.fn(async () => (storedHash === null ? null : { dataHash: storedHash })),
      upsert: mock.fn(async (args: { update: { dataHash: string } }) => ({ id: 4, dataHash: args.update.dataHash })),
    };
    const $transaction = mock.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({ standard, requirement }));
    restore = fakeTables({ standard, requirement, $transaction });
    return { standard, requirement, $transaction };
  }

  test("loads a new file: every requirement in order, and removes ones no longer listed", async () => {
    const db = fakeDb(null);
    const result = await loadStandardFile(writeSample());
    assert.deepEqual(result, { file: "pci-dss-4.0.1.json", standard: "PCI DSS 4.0.1", status: "loaded", requirements: 4, removed: 1 });
    assert.deepEqual(db.requirement.deleteMany.mock.calls[0].arguments[0].where, { standardId: 4, number: { notIn: ["1.2.9", "1.2.10", "12.10.7", "A1.1.1"] } });
    const first = db.requirement.upsert.mock.calls[0].arguments[0];
    assert.deepEqual(first.where, { standardId_number: { standardId: 4, number: "1.2.9" } });
    assert.deepEqual(first.create, {
      standardId: 4,
      number: "1.2.9",
      principal: "1",
      position: 1,
      summary: "Nine",
      appliesTo: "both",
      frequency: "Every six months",
      effectiveDate: new Date("2025-03-31T00:00:00Z"),
      milestone: 2,
      saqTypes: ["B-IP"],
    });
  });

  test("refuses to drop requirements an assessment has answered", async () => {
    const db = fakeDb(null, ["1.2.8"]);
    await assert.rejects(loadStandardFile(writeSample()), /1\.2\.8 left the data file but assessments have answered them/);
    assert.deepEqual(db.requirement.findMany.mock.calls[0].arguments[0].where, {
      standardId: 4,
      number: { notIn: ["1.2.9", "1.2.10", "12.10.7", "A1.1.1"] },
      responses: { some: {} },
    });
    assert.equal(db.requirement.deleteMany.mock.callCount(), 0);
  });

  test("skips a file that is already loaded unchanged", async () => {
    const file = writeSample();
    const first = fakeDb(null);
    await loadStandardFile(file);
    const hash = first.standard.upsert.mock.calls[0].arguments[0].update.dataHash;
    restore();

    const again = fakeDb(hash);
    assert.equal((await loadStandardFile(file)).status, "unchanged");
    assert.equal(again.$transaction.mock.callCount(), 0);
  });

  test("names the file when its data is not valid", async () => {
    fakeDb(null);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "standards-"));
    const file = path.join(dir, "broken.json");
    fs.writeFileSync(file, JSON.stringify({ ...sample(), version: "four" }));
    await assert.rejects(loadStandardFile(file), /broken\.json is not valid: .*must look like 4\.0\.1/s);
  });

  test("standardFiles leaves out the dashboard rule files", () => {
    writeSample();
    assert.deepEqual(standardFiles(dir).map((f) => path.basename(f)), ["pci-dss-4.0.1.json"]);
    assert.deepEqual(standardFiles(path.join(dir, "missing")), []);
  });
});
