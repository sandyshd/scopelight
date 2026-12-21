import { prisma } from "./db.js";
import { audit } from "./audit.js";

// Policies used to hold the PCI DSS requirements they cover as free text ("Req 7.1, 8.1").
// Now they link to the requirement list. This turns the old text into links; anything that
// can't be matched is kept in the policy's description.

/** A requirement number with at least one dot. A principal number on its own ("12") is too broad to link. */
const NUMBER = /^(?:A[1-3]|1[0-2]|[1-9])(?:\.\d+)+$/;
const PREFIX = /^(?:pci\s*(?:dss)?\s*)?(?:req(?:uirement)?s?\.?\s*)?/i;

export interface RequirementMatch {
  /** Matched requirement ids, in the order of the requirement list */
  ids: number[];
  numbers: string[];
  /** Parts of the text that matched no requirement, as written */
  unmatched: string[];
}

/**
 * Read free text such as "Req 7.1, 8.1" as requirement numbers. A number matches the
 * requirement with that number or, failing that, every requirement under it, so 12.1
 * means 12.1.1 to 12.1.4.
 */
export function matchRequirements(text: string, requirements: { id: number; number: string }[]): RequirementMatch {
  const hits = new Set<number>();
  const unmatched: string[] = [];
  for (const raw of text.split(/[,;/&\n]|\band\b/i)) {
    const piece = raw.trim();
    if (!piece) continue;
    const n = piece.replace(PREFIX, "").replace(/\.$/, "").trim().replace(/^a/, "A");
    const found = NUMBER.test(n) ? requirements.filter((r) => r.number === n) : [];
    const under = found.length || !NUMBER.test(n) ? found : requirements.filter((r) => r.number.startsWith(`${n}.`));
    if (!under.length) unmatched.push(piece);
    for (const r of under) hits.add(r.id);
  }
  const matched = requirements.filter((r) => hits.has(r.id));
  return { ids: matched.map((r) => r.id), numbers: matched.map((r) => r.number), unmatched };
}

/** The newest version of a standard, such as PCI DSS. */
export const latestStandard = (name = "PCI DSS") => prisma.standard.findFirst({ where: { name }, orderBy: { version: "desc" } });

/**
 * Convert every policy that still has free-text requirements into links to the newest
 * PCI DSS requirement list, then clear the text. Safe to run any number of times.
 * Returns the number of policies converted.
 */
export async function linkPolicyRequirements() {
  const policies = await prisma.policy.findMany({ where: { pciRequirement: { not: null } }, select: { id: true, orgId: true, pciRequirement: true, description: true } });
  if (!policies.length) return 0;
  const standard = await latestStandard();
  if (!standard) return 0; // nothing to link to yet: try again once the requirement list is loaded
  const requirements = await prisma.requirement.findMany({ where: { standardId: standard.id }, select: { id: true, number: true }, orderBy: { position: "asc" } });

  for (const p of policies) {
    const text = p.pciRequirement!.trim();
    const m = matchRequirements(text, requirements);
    const kept = m.unmatched.length ? `PCI DSS requirements that did not match the requirement list: ${m.unmatched.join(", ")}` : null;
    await prisma.policy.update({
      where: { id: p.id },
      data: {
        pciRequirement: null,
        description: kept ? [p.description, kept].filter(Boolean).join("\n\n") : p.description,
        requirements: { connect: m.ids.map((id) => ({ id })) },
      },
    });
    if (text) {
      const linked = m.numbers.length ? `linked to ${m.numbers.join(", ")}` : "nothing matched";
      await audit({ orgId: p.orgId, user: undefined, ip: undefined }, "UPDATE", "Policy", p.id, `PCI DSS requirement "${text}" converted: ${linked}`);
    }
  }
  return policies.length;
}
