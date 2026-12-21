import { prisma } from "../src/lib/db.js";

/**
 * Replace Prisma tables (delegates such as `location`) with fakes.
 * Returns a function that puts the real ones back.
 */
export function fakeTables(tables: Record<string, object>) {
  const saved = Object.keys(tables).map((name) => [name, Object.getOwnPropertyDescriptor(prisma, name)] as const);
  for (const [name, impl] of Object.entries(tables)) {
    Object.defineProperty(prisma, name, { value: impl, configurable: true, writable: true });
  }
  return () => {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(prisma, name, descriptor);
      else delete (prisma as unknown as Record<string, unknown>)[name];
    }
  };
}
