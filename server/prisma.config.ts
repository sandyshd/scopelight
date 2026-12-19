import fs from "node:fs";
import { defineConfig } from "prisma/config";

// The Prisma CLI does not read .env by itself: load server/.env so migrations use the same DATABASE_URL as the app.
if (fs.existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  datasource: { url: process.env.DATABASE_URL ?? "postgresql://pci:pci_dev@localhost:5432/pci" },
});
