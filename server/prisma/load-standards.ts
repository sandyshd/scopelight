// Load the standards in shared/standards into the database. Safe to run any number of times:
// files already loaded unchanged are skipped. Runs on container start, after migrations.
//
//   npx tsx prisma/load-standards.ts [folder]
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../src/lib/db.js";
import { loadStandards } from "../src/lib/standards.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(process.argv[2] ?? path.join(here, "../../shared/standards"));

try {
  const results = await loadStandards(dir);
  if (!results.length) console.log(`No standard data files in ${dir}`);
  for (const r of results) {
    const detail = r.status === "loaded" ? `loaded ${r.requirements} requirements${r.removed ? `, removed ${r.removed}` : ""}` : "unchanged";
    console.log(`${r.standard} (${r.file}): ${detail}`);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
