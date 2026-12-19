import { Router } from "express";
import multer from "multer";
import ExcelJS from "exceljs";
import { Readable } from "node:stream";
import { asyncH, HttpError } from "../lib/http.js";
import { canWrite } from "../lib/auth.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { buildData, delegate, getEntity } from "../lib/entityData.js";
import type { EntityDef, FieldDef } from "../../../shared/entities.js";

// Bulk upload (legacy AssetMultipleUpload / PCILocationMultipleUpload / CustomerUserMulitpleUpload)
export const importRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const MAX_ROWS = 2000;

const columnLabel = (f: FieldDef) => (f.required ? `${f.label} *` : f.label);
const importFields = (e: EntityDef) => e.fields.filter((f) => f.importable !== false);

importRouter.get(
  "/:key/template",
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    if (!e.importable) throw new HttpError(400, `${e.plural} cannot be bulk uploaded`);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(e.plural.slice(0, 31));
    const fields = importFields(e);
    ws.addRow(fields.map(columnLabel));
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((c) => (c.width = 24));
    const help = wb.addWorksheet("How to fill");
    help.addRow(["Column", "What to enter"]).font = { bold: true };
    for (const f of fields) {
      let hint = "Text";
      if (f.type === "date") hint = "Date (YYYY-MM-DD)";
      if (f.type === "number") hint = "Whole number";
      if (f.type === "bool") hint = "Yes or No";
      if (f.type === "select") hint = `One of: ${f.options!.join(", ")}`;
      if (f.type === "ref") hint = `Name of an existing ${getEntity(f.ref!).label.toLowerCase()}`;
      if (f.type === "multiref") hint = `Names of existing ${getEntity(f.ref!).plural.toLowerCase()}, separated by ;`;
      help.addRow([columnLabel(f), (f.required ? "Required. " : "") + hint]);
    }
    help.columns.forEach((c) => (c.width = 50));
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${e.key}-template.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  }),
);

function cellValue(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("text" in v) return String((v as { text: unknown }).text);
    if ("result" in v) return (v as { result: unknown }).result;
    if ("richText" in v) return (v as { richText: { text: string }[] }).richText.map((r) => r.text).join("");
  }
  return v;
}

importRouter.post(
  "/:key",
  canWrite,
  upload.single("file"),
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    if (!e.importable) throw new HttpError(400, `${e.plural} cannot be bulk uploaded`);
    if (!req.file) throw new HttpError(400, "Choose an Excel (.xlsx) or CSV file");
    const commit = req.query.commit === "true";
    const wb = new ExcelJS.Workbook();
    const name = req.file.originalname.toLowerCase();
    if (name.endsWith(".csv")) await wb.csv.read(Readable.from(req.file.buffer));
    else if (name.endsWith(".xlsx")) await wb.xlsx.load(req.file.buffer as unknown as ArrayBuffer);
    else throw new HttpError(400, "Only .xlsx and .csv files are supported");
    const ws = wb.worksheets[0];
    if (!ws) throw new HttpError(400, "The file has no worksheet");

    // Map header -> field by label (with or without *) or field name
    const fields = importFields(e);
    const headerRow = ws.getRow(1);
    const colMap = new Map<number, FieldDef>();
    headerRow.eachCell((cell, col) => {
      const h = String(cellValue(cell.value)).replace(/\*/g, "").trim().toLowerCase();
      const f = fields.find((x) => x.label.toLowerCase() === h || x.name.toLowerCase() === h);
      if (f) colMap.set(col, f);
    });
    if (!colMap.size) throw new HttpError(400, "No recognised columns. Download the template and use its header row.");

    // Lookup tables for ref/multiref by title
    const lookups = new Map<string, Map<string, number>>();
    for (const f of fields.filter((x) => x.type === "ref" || x.type === "multiref")) {
      const t = getEntity(f.ref!);
      if (lookups.has(t.key)) continue;
      const rows = await delegate(t.model).findMany({ where: { orgId: req.orgId, archived: false }, select: { id: true, [t.titleField]: true } });
      lookups.set(t.key, new Map(rows.map((r: Record<string, unknown>) => [String(r[t.titleField]).trim().toLowerCase(), r.id as number])));
    }

    const errors: { row: number; message: string }[] = [];
    const prepared: Record<string, unknown>[] = [];
    const last = Math.min(ws.rowCount, MAX_ROWS + 1);
    for (let r = 2; r <= last; r++) {
      const row = ws.getRow(r);
      const body: Record<string, unknown> = {};
      let any = false;
      try {
        for (const [col, f] of colMap) {
          const raw = cellValue(row.getCell(col).value);
          if (raw !== "" && raw !== null) any = true;
          if (f.type === "ref") {
            if (raw === "") continue;
            const id = lookups.get(f.ref!)!.get(String(raw).trim().toLowerCase());
            if (!id) throw new HttpError(400, `${f.label} "${raw}" not found`);
            body[f.name] = id;
          } else if (f.type === "multiref") {
            const names = String(raw).split(";").map((s) => s.trim()).filter(Boolean);
            body[f.name] = names.map((n) => {
              const id = lookups.get(f.ref!)!.get(n.toLowerCase());
              if (!id) throw new HttpError(400, `${f.label} "${n}" not found`);
              return id;
            });
          } else if (raw !== "") {
            body[f.name] = f.type === "bool" ? String(raw).toLowerCase() === "yes" || raw === true || String(raw).toLowerCase() === "true" : raw;
          }
        }
        if (!any) continue; // skip blank rows
        prepared.push(await buildData(e, body, req.orgId!, "create"));
      } catch (err) {
        errors.push({ row: r, message: err instanceof Error ? err.message : String(err) });
      }
    }
    if (ws.rowCount > MAX_ROWS + 1) errors.push({ row: MAX_ROWS + 2, message: `Only the first ${MAX_ROWS} rows can be uploaded at once` });

    if (!commit || errors.length) {
      return res.json({ committed: false, valid: prepared.length, errors, columns: [...colMap.values()].map((f) => f.label) });
    }
    await prisma.$transaction(
      prepared.map((data) => delegate(e.model).create({ data: { ...data, org: { connect: { id: req.orgId } } } })),
    );
    await audit(req, "IMPORT", e.label, undefined, `${prepared.length} rows from ${req.file.originalname}`);
    res.json({ committed: true, created: prepared.length, errors: [] });
  }),
);

// Export a register to Excel
importRouter.get(
  "/:key/export",
  asyncH(async (req, res) => {
    const e = getEntity(req.params.key);
    const fields = e.fields;
    const include: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.type === "ref") include[f.name.replace(/Id$/, "")] = { select: { [getEntity(f.ref!).titleField]: true } };
      if (f.type === "multiref") include[f.name] = { select: { [getEntity(f.ref!).titleField]: true } };
    }
    const rows = await delegate(e.model).findMany({ where: { orgId: req.orgId, archived: false }, include, orderBy: { id: "asc" } });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(e.plural.slice(0, 31));
    ws.addRow(["ID", ...fields.map((f) => f.label)]).font = { bold: true };
    for (const r of rows) {
      ws.addRow([
        r.id,
        ...fields.map((f) => {
          if (f.type === "ref") {
            const rel = r[f.name.replace(/Id$/, "")];
            return rel ? rel[getEntity(f.ref!).titleField] : "";
          }
          if (f.type === "multiref") return (r[f.name] ?? []).map((x: Record<string, unknown>) => x[getEntity(f.ref!).titleField]).join("; ");
          if (f.type === "bool") return r[f.name] ? "Yes" : "No";
          return r[f.name] ?? "";
        }),
      ]);
    }
    ws.columns.forEach((c) => (c.width = 22));
    await audit(req, "EXPORT", e.label, undefined, `${rows.length} rows`);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${e.key}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  }),
);
