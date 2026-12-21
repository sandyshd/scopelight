import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { SAQ_TYPES } from "../../../shared/entities.js";
import { prisma } from "./db.js";

// Security standards and their requirements, loaded from the data files in shared/standards.
// Each file holds one version of a standard (such as pci-dss-4.0.1.json). The loader runs on
// every container start, after migrations, and skips a file it has already loaded unchanged.

/** Bump when the loader stores rows differently, so every file is loaded again. */
const LOADER_VERSION = 1;

/** "1.2.9" or "A2.1.1": a principal requirement (1 to 12, or appendix A1 to A3), then numbers. */
const REQUIREMENT_NUMBER = /^(?:[1-9]|1[0-2]|A[1-3])(?:\.[1-9]\d*)+$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const APPLIES_TO = ["merchant", "service provider", "both"] as const;
/** The only SAQ for service providers; every other SAQ is for merchants. */
const SERVICE_PROVIDER_SAQ = "D-Service Provider";

const requirementSchema = z
  .object({
    number: z.string().regex(REQUIREMENT_NUMBER, "must look like 1.2.9 or A2.1.1"),
    summary: z.string().trim().min(1).max(300),
    appliesTo: z.enum(APPLIES_TO),
    frequency: z.string().trim().min(1).nullable().default(null),
    effectiveDate: z.string().regex(ISO_DATE, "must be a date like 2025-03-31").nullable().default(null),
    milestone: z.number().int().min(1).max(6).nullable().default(null),
    saqs: z.array(z.enum(SAQ_TYPES)).default([]),
  })
  .strict();

const standardFileSchema = z
  .object({
    name: z.string().trim().min(1),
    version: z.string().regex(/^\d+(?:\.\d+)*$/, "must look like 4.0.1"),
    published: z.string().regex(/^\d{4}-\d{2}$/, "must look like 2024-06").nullable().default(null),
    /** The official documents the data was taken from, with their revisions. */
    sources: z
      .array(z.object({ title: z.string().trim().min(1), revision: z.string().trim().min(1).optional(), url: z.url().optional() }).strict())
      .min(1),
    requirements: z.array(requirementSchema).min(1),
  })
  .strict();

export type StandardFile = z.output<typeof standardFileSchema>;
export type ParsedRequirement = StandardFile["requirements"][number] & { principal: string; position: number };
export type ParsedStandard = Omit<StandardFile, "requirements"> & { requirements: ParsedRequirement[] };

/** Rank of one part of a requirement number: 1 to 12 first, then appendices A1 to A3. */
function partRank(part: string) {
  const appendix = /^A(\d+)$/.exec(part);
  return appendix ? 1000 + Number(appendix[1]) : Number(part);
}

/** Order requirement numbers as the standard does: 1.2.9 before 1.2.10, 12.10.7 before A1.1.1. */
export function compareRequirementNumbers(a: string, b: string) {
  const pa = a.split(".");
  const pb = b.split(".");
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] === undefined) return -1;
    if (pb[i] === undefined) return 1;
    const d = partRank(pa[i]) - partRank(pb[i]);
    if (d) return d;
  }
  return 0;
}

/** Validate a data file and put its requirements in order. Throws with every problem found. */
export function parseStandardFile(raw: unknown): ParsedStandard {
  const file = standardFileSchema.parse(raw);
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const r of file.requirements) {
    if (seen.has(r.number)) problems.push(`${r.number}: listed more than once`);
    seen.add(r.number);
    if (new Set(r.saqs).size !== r.saqs.length) problems.push(`${r.number}: an SAQ is listed more than once`);
    if (r.appliesTo === "service provider" && r.saqs.some((s) => s !== SERVICE_PROVIDER_SAQ)) {
      problems.push(`${r.number}: applies to service providers only, so only SAQ ${SERVICE_PROVIDER_SAQ} can include it`);
    }
    if (r.appliesTo === "merchant" && r.saqs.includes(SERVICE_PROVIDER_SAQ)) {
      problems.push(`${r.number}: applies to merchants only, so SAQ ${SERVICE_PROVIDER_SAQ} cannot include it`);
    }
  }
  if (problems.length) throw new Error(`${file.name} ${file.version}:\n  ${problems.join("\n  ")}`);
  const requirements = [...file.requirements]
    .sort((a, b) => compareRequirementNumbers(a.number, b.number))
    .map((r, i) => ({ ...r, principal: r.number.split(".")[0], position: i + 1 }));
  return { ...file, requirements };
}

export type LoadResult = { file: string; standard: string; status: "loaded" | "unchanged"; requirements: number; removed: number };

/** Load one data file into the Standard and Requirement tables, unless it is already loaded unchanged. */
export async function loadStandardFile(file: string): Promise<LoadResult> {
  const text = fs.readFileSync(file, "utf8");
  const dataHash = crypto.createHash("sha256").update(`${LOADER_VERSION}\n${text}`).digest("hex");
  let std: ParsedStandard;
  try {
    std = parseStandardFile(JSON.parse(text));
  } catch (err) {
    throw new Error(`${path.basename(file)} is not valid: ${err instanceof Error ? err.message : String(err)}`);
  }
  const label = `${std.name} ${std.version}`;
  const key = { name_version: { name: std.name, version: std.version } };

  const existing = await prisma.standard.findUnique({ where: key, select: { dataHash: true } });
  if (existing?.dataHash === dataHash) {
    return { file: path.basename(file), standard: label, status: "unchanged", requirements: std.requirements.length, removed: 0 };
  }

  const removed = await prisma.$transaction(
    async (tx) => {
      const standard = await tx.standard.upsert({
        where: key,
        create: { name: std.name, version: std.version, published: std.published, dataHash },
        update: { published: std.published, dataHash },
      });
      // Requirements dropped from the file go too, unless an assessment has answered them:
      // then the whole load rolls back rather than lose those answers.
      const dropped = { standardId: standard.id, number: { notIn: std.requirements.map((r) => r.number) } };
      const answered = await tx.requirement.findMany({ where: { ...dropped, responses: { some: {} } }, select: { number: true } });
      if (answered.length) {
        throw new Error(`${label}: ${answered.map((r) => r.number).join(", ")} left the data file but assessments have answered them`);
      }
      const gone = await tx.requirement.deleteMany({ where: dropped });
      for (const r of std.requirements) {
        const row = {
          principal: r.principal,
          position: r.position,
          summary: r.summary,
          appliesTo: r.appliesTo,
          frequency: r.frequency,
          effectiveDate: r.effectiveDate ? new Date(`${r.effectiveDate}T00:00:00Z`) : null,
          milestone: r.milestone,
          saqTypes: r.saqs,
        };
        await tx.requirement.upsert({
          where: { standardId_number: { standardId: standard.id, number: r.number } },
          create: { standardId: standard.id, number: r.number, ...row },
          update: row,
        });
      }
      return gone.count;
    },
    { timeout: 120_000 },
  );
  return { file: path.basename(file), standard: label, status: "loaded", requirements: std.requirements.length, removed };
}

/** The data files in a folder: every .json file except the dashboard rule files (*.rules.json). */
export function standardFiles(dir: string) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json") && !f.endsWith(".rules.json"))
    .sort()
    .map((f) => path.join(dir, f));
}

export async function loadStandards(dir: string) {
  const results: LoadResult[] = [];
  for (const file of standardFiles(dir)) results.push(await loadStandardFile(file));
  return results;
}
