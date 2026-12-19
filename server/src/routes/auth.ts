import { Router } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncH, HttpError } from "../lib/http.js";
import { authenticate, clearSession, issueSession, passwordProblem, type RoleName } from "../lib/auth.js";
import { audit } from "../lib/audit.js";

export const authRouter = Router();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

const MAX_FAILED = 10; // PCI DSS 8.3.4: lock after no more than 10 attempts
const LOCK_MINUTES = 30;

authRouter.post(
  "/login",
  loginLimiter,
  asyncH(async (req, res) => {
    const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, include: { org: true } });
    const fail = async () => {
      await audit(req, "LOGIN_FAILED", "User", user?.id, email, user?.orgId ?? null);
      throw new HttpError(401, "Email or password is incorrect");
    };
    if (!user || !user.active) return fail();
    if (user.lockedUntil && user.lockedUntil > new Date()) throw new HttpError(423, "Account locked after too many attempts. Try again later.");
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      const failed = user.failedLogins + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLogins: failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60000) : null },
      });
      return fail();
    }
    await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    const session = { id: user.id, email: user.email, name: user.name, role: user.role as RoleName, orgId: user.orgId };
    issueSession(res, session);
    req.user = session;
    await audit(req, "LOGIN", "User", user.id, undefined, user.orgId);
    res.json({ user: { ...session, orgName: user.org?.name ?? null } });
  }),
);

authRouter.post("/logout", (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

authRouter.get(
  "/me",
  authenticate,
  asyncH(async (req, res) => {
    const org = req.user!.orgId ? await prisma.organization.findUnique({ where: { id: req.user!.orgId } }) : null;
    res.json({ user: { ...req.user, orgName: org?.name ?? null } });
  }),
);

authRouter.post(
  "/change-password",
  authenticate,
  asyncH(async (req, res) => {
    const { current, next } = z.object({ current: z.string(), next: z.string() }).parse(req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (!(await bcrypt.compare(current, user.passwordHash))) throw new HttpError(400, "Current password is incorrect");
    const problem = passwordProblem(next);
    if (problem) throw new HttpError(400, problem);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 12) } });
    await audit(req, "PASSWORD_CHANGED", "User", user.id);
    res.json({ ok: true });
  }),
);
