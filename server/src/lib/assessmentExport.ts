import ExcelJS from "exceljs";
import { PRINCIPAL_LABELS } from "../../../shared/entities.js";
import { typeLabel, type AssessmentDto } from "./assessments.js";

// The Excel file a merchant sends to their QSA or acquirer: a summary, every response, and
// one sheet for each SAQ appendix that needs an explanation.

type Response = AssessmentDto["responses"][number];

const date = (v: string | Date | null | undefined) => (v ? new Date(v) : null);
const evidenceText = (r: Response) => r.evidence.map((e) => `${e.kind}: ${e.title}`).join("\n");

function addSheet(wb: ExcelJS.Workbook, name: string, columns: { header: string; width: number; wrap?: boolean; date?: boolean }[], rows: unknown[][]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({
    header: c.header,
    width: c.width,
    style: { alignment: { vertical: "top", wrapText: !!c.wrap }, ...(c.date ? { numFmt: "yyyy-mm-dd" } : {}) },
  }));
  ws.getRow(1).font = { bold: true };
  for (const r of rows) ws.addRow(r);
  if (!rows.length) ws.addRow(["None"]);
  return ws;
}

/** Explanations required by one SAQ appendix: the requirement, its summary and the explanation. */
function appendixSheet(wb: ExcelJS.Workbook, name: string, heading: string, responses: Response[]) {
  addSheet(
    wb,
    name,
    [
      { header: "Requirement", width: 13 },
      { header: "Summary", width: 60, wrap: true },
      { header: heading, width: 70, wrap: true },
    ],
    responses.map((r) => [r.number, r.summary, r.justification ?? ""]),
  );
}

export function assessmentWorkbook(a: AssessmentDto, orgName: string, now = new Date()) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Scopelight";
  wb.created = now;

  const answered = (s: string) => a.responses.filter((r) => r.status === s);
  const summary = wb.addWorksheet("Summary");
  summary.columns = [{ width: 28 }, { width: 70, style: { alignment: { wrapText: true, vertical: "top" } } }];
  const period = a.periodStart || a.periodEnd ? `${a.periodStart ?? "?"} to ${a.periodEnd ?? "?"}` : "";
  const facts: [string, unknown][] = [
    ["Organisation", orgName],
    ["Assessment", a.name],
    ["Type", typeLabel(a.type)],
    ["Standard", `${a.standard.name} v${a.standard.version}`],
    ["Payment channels", a.channels.map((c) => c.name).join(", ")],
    ["Assessment period", period],
    ["Assessor", a.assessor ?? ""],
    ["Status", a.status],
    ["Completed", a.completedAt ? `${a.completedAt.toISOString().slice(0, 10)}${a.completedBy ? ` by ${a.completedBy}` : ""}` : ""],
    ["Exported", now.toISOString().slice(0, 16).replace("T", " ") + " UTC"],
  ];
  for (const [k, v] of facts) summary.addRow([k, v]).getCell(1).font = { bold: true };
  summary.addRow([]);
  summary.addRow(["Response", "Requirements"]).font = { bold: true };
  for (const s of a.statuses) summary.addRow([s, answered(s).length]);
  summary.addRow(["Not answered", a.progress.total - a.progress.answered]);
  summary.addRow(["Total", a.progress.total]).font = { bold: true };

  addSheet(
    wb,
    "Responses",
    [
      { header: "Requirement", width: 13 },
      { header: "Principal requirement", width: 30, wrap: true },
      { header: "Summary", width: 60, wrap: true },
      { header: "Applies to", width: 16 },
      { header: "Response", width: 20 },
      { header: "Explanation", width: 50, wrap: true },
      { header: "Owner", width: 20 },
      { header: "Due date", width: 12, date: true },
      { header: "Last tested", width: 12, date: true },
      { header: "Evidence", width: 50, wrap: true },
      { header: "Updated by", width: 26 },
    ],
    a.responses.map((r) => [
      r.number,
      `${r.principal} ${PRINCIPAL_LABELS[r.principal] ?? ""}`.trim(),
      r.summary,
      r.appliesTo,
      r.status ?? "Not answered",
      r.justification ?? "",
      r.owner ?? "",
      date(r.dueDate),
      date(r.lastTested),
      evidenceText(r),
      r.updatedBy ?? "",
    ]),
  );

  appendixSheet(wb, "Appendix B - CCW", "Compensating control", answered("In Place with CCW"));
  appendixSheet(wb, "Appendix C - Not applicable", "Why it does not apply", answered("Not Applicable"));
  if (a.statuses.includes("Not Tested")) appendixSheet(wb, "Appendix D - Not tested", "Why it was not tested", answered("Not Tested"));
  addSheet(
    wb,
    "Not in place",
    [
      { header: "Requirement", width: 13 },
      { header: "Summary", width: 60, wrap: true },
      { header: "Owner", width: 20 },
      { header: "Due date", width: 12, date: true },
      { header: "Notes", width: 50, wrap: true },
    ],
    answered("Not in Place").map((r) => [r.number, r.summary, r.owner ?? "", date(r.dueDate), r.justification ?? ""]),
  );
  return wb;
}

/** A file name from the assessment name: "SAQ B-IP 2026" gives "SAQ-B-IP-2026.xlsx". */
export const exportFileName = (name: string) => `${name.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "assessment"}.xlsx`;

