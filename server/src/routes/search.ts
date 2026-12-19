import { Router } from "express";
import { ENTITIES } from "../../../shared/entities.js";
import { asyncH } from "../lib/http.js";
import { delegate, searchWhere } from "../lib/entityData.js";

// Global search across every register (powers the ⌘K command palette).
export const searchRouter = Router();

searchRouter.get(
  "/",
  asyncH(async (req, res) => {
    const q = String(req.query.q ?? "").trim().slice(0, 100);
    if (q.length < 2) return res.json([]);
    const groups = await Promise.all(
      ENTITIES.map(async (e) => {
        const where = { orgId: req.orgId, archived: false, ...searchWhere(e, q) };
        if (!("OR" in where)) return [];
        const secondary = e.fields.find((f) => f.list && f.name !== e.titleField && ["text", "select"].includes(f.type));
        const rows = await delegate(e.model).findMany({
          where,
          select: { id: true, [e.titleField]: true, ...(secondary ? { [secondary.name]: true } : {}) },
          take: 5,
          orderBy: { id: "desc" },
        });
        return rows.map((r: Record<string, unknown>) => ({
          entity: e.key,
          label: e.label,
          id: r.id,
          title: String(r[e.titleField]),
          subtitle: secondary && r[secondary.name] ? `${secondary.label}: ${r[secondary.name]}` : undefined,
        }));
      }),
    );
    res.json(groups.flat().slice(0, 40));
  }),
);
