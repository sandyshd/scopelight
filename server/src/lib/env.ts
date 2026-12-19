import fs from "node:fs";
import path from "node:path";

// Minimal .env loader for local dev (Azure injects real env vars / Key Vault refs).
const envFile = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
}

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable ${name}`);
  return v;
}

export const env = {
  port: Number(process.env.PORT ?? 8080),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  isProd: process.env.NODE_ENV === "production",
  uploadDir: process.env.UPLOAD_DIR ?? path.resolve(process.cwd(), "uploads"),
  blobConnection: process.env.AZURE_STORAGE_CONNECTION_STRING,
  blobContainer: process.env.AZURE_STORAGE_CONTAINER ?? "documents",
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB ?? 20),
};
