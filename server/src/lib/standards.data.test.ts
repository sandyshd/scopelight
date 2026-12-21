import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SAQ_TYPES } from "../../../shared/entities.js";
import { parseStandardFile } from "./standards.js";

// Checks the real data file against the official PCI SSC documents. Each SAQ must list
// exactly the requirements its own document lists.
//
// The counts below are taken from the SAQ documents themselves (the requirements in each
// SAQ's Section 2), never from our data file, with the revision they were counted from.
// null means nobody has counted that SAQ yet, which fails the test once the data file exists.
// Requirements each SAQ asks about, counted from its requirement tables. Rows the SAQ marks as
// "intentionally left blank", or that only list a requirement as not applicable to that SAQ
// type (D-Merchant lists the service-provider-only ones that way), are not counted.
const OFFICIAL_SAQ_COUNTS: Record<(typeof SAQ_TYPES)[number], { count: number; source: string } | null> = {
  A: { count: 27, source: "SAQ A v4.0.1, Revision 1 (January 2025)" },
  "A-EP": { count: 139, source: "SAQ A-EP v4.0.1 (October 2024)" },
  B: { count: 27, source: "SAQ B v4.0.1 (October 2024)" },
  "B-IP": { count: 50, source: "SAQ B-IP v4.0.1 (October 2024)" },
  C: { count: 123, source: "SAQ C v4.0.1 (October 2024)" },
  "C-VT": { count: 54, source: "SAQ C-VT v4.0.1 (October 2024)" },
  P2PE: { count: 21, source: "SAQ P2PE v4.0.1 (October 2024)" },
  SPoC: { count: 22, source: "SAQ SPoC v4.0.1 (October 2024)" },
  "D-Merchant": { count: 233, source: "SAQ D for Merchants v4.0.1 (October 2024)" },
  "D-Service Provider": { count: 259, source: "SAQ D for Service Providers v4.0.1, Revision 2 (January 2025)" },
};

const here = path.dirname(fileURLToPath(import.meta.url));
const dataFile = path.resolve(here, "../../../shared/standards/pci-dss-4.0.1.json");

describe("PCI DSS v4.0.1 data file", () => {
  if (!fs.existsSync(dataFile)) {
    test.todo("shared/standards/pci-dss-4.0.1.json has not been added yet");
    return;
  }
  const std = parseStandardFile(JSON.parse(fs.readFileSync(dataFile, "utf8")));

  test("is PCI DSS 4.0.1", () => {
    assert.deepEqual([std.name, std.version], ["PCI DSS", "4.0.1"]);
  });

  test("uses SAQ A Revision 1, which dropped 6.4.3, 11.6.1 and 12.3.1", () => {
    const inA = std.requirements.filter((r) => r.saqs.includes("A")).map((r) => r.number);
    for (const n of ["6.4.3", "11.6.1", "12.3.1"]) assert.ok(!inA.includes(n), `${n} should not be in SAQ A`);
  });

  for (const saq of SAQ_TYPES) {
    test(`SAQ ${saq} has the same number of requirements as the official document`, () => {
      const official = OFFICIAL_SAQ_COUNTS[saq];
      if (!official) assert.fail(`No official count for SAQ ${saq} yet: count the requirements in the SAQ document and add it to OFFICIAL_SAQ_COUNTS`);
      const listed = std.requirements.filter((r) => r.saqs.includes(saq)).length;
      assert.equal(listed, official.count, `SAQ ${saq}: data file lists ${listed}, ${official.source} lists ${official.count}`);
    });
  }
});
