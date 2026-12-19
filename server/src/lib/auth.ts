import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "./env.js";
import { HttpError } from "./http.js";
import { prisma } from "./db.js";

export type RoleName = "PLATFORM_ADMIN" | "MERCHANT_ADMIN" | "MERCHANT_USER" | "AUDITOR";

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: RoleName;
  orgId: number | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
      orgId?: number; // tenant the request acts on
    }
  }
}

export const COOKIE = "sl_session";
const SESSION_HOURS = 8; // PCI DSS 8.2.8 idle timeout is 15 min; client also auto-logs out on idle

export function issueSession(res: Response, user: SessionUser) {
  const token = jwt.sign(user, env.jwtSecret, { expiresIn: `${SESSION_HOURS}h` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: "strict",
    maxAge: SESSION_HOURS * 3600 * 1000,
  });
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE);
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next(new HttpError(401, "Not signed in"));
  try {
    const u = jwt.verify(token, env.jwtSecret) as SessionUser;
    // Re-check the account is still active (deactivation takes effect immediately).
    const db = await prisma.user.findUnique({ where: { id: u.id }, select: { active: true, role: true, orgId: true } });
    if (!db || !db.active) return next(new HttpError(401, "Account disabled"));
    req.user = { ...u, role: db.role as RoleName, orgId: db.orgId };
    if (req.user.role === "PLATFORM_ADMIN") {
      const h = req.header("x-org-id");
      if (h) req.orgId = Number(h);
    } else if (req.user.orgId) {
      req.orgId = req.user.orgId;
    }
    next();
  } catch {
    next(new HttpError(401, "Session expired"));
  }
}

export function requireOrg(req: Request, _res: Response, next: NextFunction) {
  if (!req.orgId) return next(new HttpError(400, "Select a merchant organisation first"));
  next();
}

export const requireRole =
  (...roles: RoleName[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) return next(new HttpError(403, "You do not have permission for this action"));
    next();
  };

export const canWrite = requireRole("PLATFORM_ADMIN", "MERCHANT_ADMIN", "MERCHANT_USER");
export const canAdmin = requireRole("PLATFORM_ADMIN", "MERCHANT_ADMIN");

// PCI DSS v4 8.3.6: min 12 chars, letters and numbers.
export function passwordProblem(pw: string): string | null {
  if (pw.length < 12) return "Password must be at least 12 characters";
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Password must contain letters and numbers";
  return null;
}
