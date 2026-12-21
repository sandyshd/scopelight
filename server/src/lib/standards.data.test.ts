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
const OFFICIAL_SAQ_COUNTS: Record<(typeof SAQ_TYPES)[number], { count: number; source: string } | null> = {
  A: null, // use the January 2025 revision of SAQ A
  "A-EP": null,
  B: null,
  "B-IP": null,
  C: null,
  "C-VT": null,
  P2PE: null,
  SPoC: null,
  "D-Merchant": null,
  "D-Service Provider": null,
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

  for (const saq of SAQ_TYPES) {
    test(`SAQ ${saq} has the same number of requirements as the official document`, () => {
      const official = OFFICIAL_SAQ_COUNTS[saq];
      if (!official) assert.fail(`No official count for SAQ ${saq} yet: count the requirements in the SAQ document and add it to OFFICIAL_SAQ_COUNTS`);
      const listed = std.requirements.filter((r) => r.saqs.includes(saq)).length;
      assert.equal(listed, official.count, `SAQ ${saq}: data file lists ${listed}, ${official.source} lists ${official.count}`);
    });
  }
});
