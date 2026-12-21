import "./lib/env.js";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { env } from "./lib/env.js";
import { HttpError } from "./lib/http.js";
import { authenticate, requireOrg } from "./lib/auth.js";
import { prisma } from "./lib/db.js";
import { authRouter } from "./routes/auth.js";
import { entityRouter } from "./routes/entities.js";
import { documentRouter, commentRouter } from "./routes/documents.js";
import { importRouter } from "./routes/import.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { adminRouter } from "./routes/admin.js";
import { searchRouter } from "./routes/search.js";
import { standardsRouter } from "./routes/standards.js";
import { assessmentRouter } from "./routes/assessments.js";

const app = express();
app.set("trust proxy", 1); // behind Azure Container Apps ingress
app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", "data:"], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'"] },
    },
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// CSRF defence for cookie auth: state-changing API calls must come from our own JS.
app.use("/api", (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.header("x-requested-with") !== "scopelight") return next(new HttpError(403, "Missing request header"));
  next();
});

app.get("/api/health", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ ok: true });
});
app.use("/api/auth", authRouter);
app.use("/api/admin", authenticate, adminRouter);
app.use("/api/entities", authenticate, requireOrg, entityRouter);
app.use("/api/documents", authenticate, requireOrg, documentRouter);
app.use("/api/comments", authenticate, requireOrg, commentRouter);
app.use("/api/import", authenticate, requireOrg, importRouter);
app.use("/api/dashboard", authenticate, requireOrg, dashboardRouter);
app.use("/api/search", authenticate, requireOrg, searchRouter);
app.use("/api/standards", authenticate, standardsRouter);
app.use("/api/assessments", authenticate, requireOrg, assessmentRouter);
app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));

// Serve the built React app
const here = path.dirname(fileURLToPath(import.meta.url));
const webDist = [path.resolve(here, "../../web/dist"), path.resolve(here, "../web/dist"), path.resolve(process.cwd(), "web/dist")].find((p) =>
  fs.existsSync(p),
);
if (webDist) {
  app.use(express.static(webDist, { index: false, maxAge: "1h" }));
  app.get("*", (_req, res) => res.sendFile(path.join(webDist, "index.html")));
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const e = err as any;
  if (e?.code === "LIMIT_FILE_SIZE") return res.status(400).json({ error: `File is larger than ${env.maxUploadMb} MB` });
  if (e?.code === "P2003") return res.status(409).json({ error: "This record is linked to other records and cannot be deleted" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong. The error has been logged." });
});

app.listen(env.port, () => console.log(`Scopelight listening on :${env.port}`));
