import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncH, HttpError } from "../lib/http.js";
import { canAdmin, passwordProblem, requireRole } from "../lib/auth.js";
import { audit } from "../lib/audit.js";

export const adminRouter = Router();
const platformOnly = requireRole("PLATFORM_ADMIN");

// ---------- Organisations (legacy Admin > CustomerList / CompanyRegistrationRequest) ----------
const orgSchema = z.object({
  name: z.string().trim().min(2).max(200),
  industry: z.string().trim().max(100).optional().nullable(),
  contactName: z.string().trim().max(200).optional().nullable(),
  contactEmail: z.string().trim().email().optional().nullable().or(z.literal("")),
  phone: z.string().trim().max(50).optional().nullable(),
  address: z.string().trim().max(1000).optional().nullable(),
  active: z.boolean().optional(),
});

adminRouter.get(
  "/orgs",
  platformOnly,
  asyncH(async (_req, res) => {
    const orgs = await prisma.organization.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { users: true, assets: true, risks: true, paymentChannels: true } } },
    });
    res.json(orgs);
  }),
);

adminRouter.post(
  "/orgs",
  platformOnly,
  asyncH(async (req, res) => {
    const body = orgSchema
      .extend({ adminName: z.string().trim().min(2), adminEmail: z.string().trim().email(), adminPassword: z.string() })
      .parse(req.body);
    const problem = passwordProblem(body.adminPassword);
    if (problem) throw new HttpError(400, problem);
    if (await prisma.user.findUnique({ where: { email: body.adminEmail.toLowerCase() } })) throw new HttpError(409, "A user with that email already exists");
    const { adminName, adminEmail, adminPassword, ...org } = body;
    const created = await prisma.organization.create({
      data: {
        ...org,
        contactEmail: org.contactEmail || null,
        users: { create: { name: adminName, email: adminEmail.toLowerCase(), role: "MERCHANT_ADMIN", passwordHash: await bcrypt.hash(adminPassword, 12) } },
      },
    });
    await audit(req, "CREATE", "Organization", created.id, created.name, created.id);
    res.status(201).json(created);
  }),
);

adminRouter.put(
  "/orgs/:id",
  platformOnly,
  asyncH(async (req, res) => {
    const body = orgSchema.partial().parse(req.body);
    const updated = await prisma.organization.update({ where: { id: Number(req.params.id) }, data: { ...body, contactEmail: body.contactEmail || null } });
    await audit(req, "UPDATE", "Organization", updated.id, undefined, updated.id);
    res.json(updated);
  }),
);

// ---------- Organisation profile for merchant admins ----------
adminRouter.get(
  "/org",
  asyncH(async (req, res) => {
    if (!req.orgId) throw new HttpError(400, "No organisation selected");
    res.json(await prisma.organization.findUniqueOrThrow({ where: { id: req.orgId } }));
  }),
);

adminRouter.put(
  "/org",
  canAdmin,
  asyncH(async (req, res) => {
    if (!req.orgId) throw new HttpError(400, "No organisation selected");
    const body = orgSchema.omit({ active: true }).partial().parse(req.body);
    const updated = await prisma.organization.update({ where: { id: req.orgId }, data: { ...body, contactEmail: body.contactEmail || null } });
    await audit(req, "UPDATE", "Organization", updated.id);
    res.json(updated);
  }),
);

// ---------- Users (legacy CustomerUserMaster, Admin UserDetails) ----------
const userSelect = { id: true, email: true, name: true, role: true, active: true, lastLoginAt: true, createdAt: true, orgId: true, lockedUntil: true } as const;
const ROLES = ["MERCHANT_ADMIN", "MERCHANT_USER", "AUDITOR"] as const;

adminRouter.get(
  "/users",
  canAdmin,
  asyncH(async (req, res) => {
    if (!req.orgId) throw new HttpError(400, "Select an organisation");
    res.json(await prisma.user.findMany({ where: { orgId: req.orgId }, select: userSelect, orderBy: { name: "asc" } }));
  }),
);

adminRouter.post(
  "/users",
  canAdmin,
  asyncH(async (req, res) => {
    if (!req.orgId) throw new HttpError(400, "Select an organisation");
    const body = z.object({ name: z.string().trim().min(2), email: z.string().trim().email(), role: z.enum(ROLES), password: z.string() }).parse(req.body);
    const problem = passwordProblem(body.password);
    if (problem) throw new HttpError(400, problem);
    if (await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } })) throw new HttpError(409, "A user with that email already exists");
    const u = await prisma.user.create({
      data: { name: body.name, email: body.email.toLowerCase(), role: body.role, orgId: req.orgId, passwordHash: await bcrypt.hash(body.password, 12) },
      select: userSelect,
    });
    await audit(req, "CREATE", "User", u.id, `${u.email} as ${u.role}`);
    res.status(201).json(u);
  }),
);

adminRouter.put(
  "/users/:id",
  canAdmin,
  asyncH(async (req, res) => {
    const id = Number(req.params.id);
    const target = await prisma.user.findFirst({ where: { id, orgId: req.orgId } });
    if (!target) throw new HttpError(404, "User not found");
    const body = z
      .object({ name: z.string().trim().min(2).optional(), role: z.enum(ROLES).optional(), active: z.boolean().optional(), password: z.string().optional(), unlock: z.boolean().optional() })
      .parse(req.body);
    if (id === req.user!.id && (body.active === false || (body.role && body.role !== target.role))) throw new HttpError(400, "You cannot deactivate or change the role of your own account");
    const data: Record<string, unknown> = {};
    if (body.name) data.name = body.name;
    if (body.role) data.role = body.role;
    if (body.active !== undefined) data.active = body.active;
    if (body.unlock) Object.assign(data, { failedLogins: 0, lockedUntil: null });
    if (body.password) {
      const problem = passwordProblem(body.password);
      if (problem) throw new HttpError(400, problem);
      data.passwordHash = await bcrypt.hash(body.password, 12);
    }
    const u = await prisma.user.update({ where: { id }, data, select: userSelect });
    await audit(req, "UPDATE", "User", id, Object.keys(data).filter((k) => k !== "passwordHash").concat(body.password ? ["password reset"] : []).join(", "));
    res.json(u);
  }),
);

// ---------- Audit trail ----------
adminRouter.get(
  "/audit-log",
  requireRole("PLATFORM_ADMIN", "MERCHANT_ADMIN", "AUDITOR"),
  asyncH(async (req, res) => {
    if (!req.orgId) throw new HttpError(400, "Select an organisation");
    const page = Math.max(1, Number(req.query.page ?? 1));
    const where: Record<string, unknown> = { orgId: req.orgId };
    if (req.query.action) where.action = String(req.query.action);
    if (req.query.q) where.OR = [{ userEmail: { contains: String(req.query.q), mode: "insensitive" } }, { detail: { contains: String(req.query.q), mode: "insensitive" } }, { entityType: { contains: String(req.query.q), mode: "insensitive" } }];
    const [total, items] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * 50, take: 50 }),
    ]);
    res.json({ total, page, pageSize: 50, items });
  }),
);
