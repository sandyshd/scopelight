import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { computeStatus, type StatusData } from "./complianceStatus.js";

const NOW = new Date("2026-06-15T12:00:00Z");
const daysFromNow = (n: number) => new Date(NOW.getTime() + n * 86400000);

/** Status data with only the records a test cares about; each record holds only the fields it uses. */
function data(records: Partial<Record<keyof StatusData, object[]>> = {}): StatusData {
  const empty = { processors: [], team: [], trainings: [], requests: [], policies: [], assets: [], projects: [], reviews: [], risks: [], thirdParties: [], channels: [] };
  return { ...empty, ...records } as unknown as StatusData;
}
const score = (s: ReturnType<typeof computeStatus>, key: string) => s.areas.find((a) => a.key === key)!.score;

describe("computeStatus", () => {
  test("an organisation with no records scores only the areas with nothing outstanding", () => {
    const s = computeStatus(data(), NOW);
    assert.equal(s.areas.length, 12);
    const full = s.areas.filter((a) => a.score === 100).map((a) => a.key);
    assert.deepEqual(full, ["requests", "projects", "risks"]);
    assert.equal(s.overall, 25);
    assert.equal(s.overallStatus, "Non-compliant");
  });

  test("open risks cost points by rating and lateness; resolved risks cost nothing", () => {
    const s = computeStatus(
      data({
        risks: [
          { id: 1, name: "A", status: "OPEN", rating: "HIGH", resolveBy: daysFromNow(-1) },
          { id: 2, name: "B", status: "IN_PROGRESS", rating: "HIGH", resolveBy: null },
          { id: 3, name: "C", status: "OPEN", rating: "MEDIUM", resolveBy: null },
          { id: 4, name: "D", status: "RESOLVED", rating: "HIGH", resolveBy: daysFromNow(-30) },
        ],
      }),
      NOW,
    );
    assert.equal(score(s, "risks"), 100 - 2 * 20 - 5 - 10);
    assert.deepEqual(s.risks, { open: 3, byRating: { HIGH: 2, MEDIUM: 1, LOW: 0 }, overdue: 1 });
  });

  test("area scores stay between 0 and 100", () => {
    const risks = Array.from({ length: 6 }, (_, i) => ({ id: i, name: `R${i}`, status: "OPEN", rating: "HIGH", resolveBy: null }));
    assert.equal(score(computeStatus(data({ risks }), NOW), "risks"), 0);
  });

  test("the latest ASV scan counts: full marks within 90 days, half within 120", () => {
    const asv = (days: number, result = "Pass") => ({ id: days, kind: "ASV", title: "Scan", result, reviewDate: daysFromNow(-days), nextDue: null });
    assert.equal(score(computeStatus(data({ reviews: [asv(80)] }), NOW), "asv"), 100);
    assert.equal(score(computeStatus(data({ reviews: [asv(100)] }), NOW), "asv"), 50);
    assert.equal(score(computeStatus(data({ reviews: [asv(130)] }), NOW), "asv"), 0);
    assert.equal(score(computeStatus(data({ reviews: [asv(10, "Pending")] }), NOW), "asv"), 50);
    // Reviews arrive newest first: a recent failure outweighs an older pass
    assert.equal(score(computeStatus(data({ reviews: [asv(10, "Fail"), asv(40)] }), NOW), "asv"), 0);
  });

  test("training only counts if completed in the last 12 months", () => {
    const trainings = [
      { status: "Completed", completedAt: daysFromNow(-30) },
      { status: "Completed", completedAt: daysFromNow(-400) },
      { status: "Assigned", completedAt: null },
      { status: "Completed", completedAt: daysFromNow(-200) },
    ];
    assert.equal(score(computeStatus(data({ trainings }), NOW), "training"), 50);
  });

  test("the PCI team needs a lead and at least two people for full marks", () => {
    assert.equal(score(computeStatus(data({ team: [{ pciRole: "PCI lead" }, { pciRole: "Finance" }] }), NOW), "team"), 100);
    assert.equal(score(computeStatus(data({ team: [{ pciRole: "Finance" }] }), NOW), "team"), 50);
  });

  test("expiries list the next 60 days in date order and flag the ones already past", () => {
    const s = computeStatus(
      data({
        channels: [
          { id: 1, name: "Web", channelType: "E-commerce", saqType: "A", aocExpiry: daysFromNow(20) },
          { id: 2, name: "Phone", channelType: "Other", saqType: "C", aocExpiry: daysFromNow(200) },
        ],
        policies: [{ id: 5, name: "Access", status: "Approved", lastReviewed: null, nextReview: daysFromNow(-3) }],
      }),
      NOW,
    );
    assert.deepEqual(
      s.expiries.map((x) => [x.what, x.overdue]),
      [
        ["Policy review: Access", true],
        ["AOC: Web", false],
      ],
    );
    assert.equal(score(s, "channels"), 100);
    assert.deepEqual(s.channels.map((c) => c.aocValid), [true, true]);
  });
});
