import { RESPONSE_STATUSES, type ResponseStatus } from "../../shared/entities";

export interface Progress {
  total: number;
  answered: number;
  byStatus: Record<ResponseStatus, number>;
}

export interface AssessmentSummary {
  id: number;
  name: string;
  type: string;
  standard: { name: string; version: string };
  channels: { id: number; name: string }[];
  periodStart: string | null;
  periodEnd: string | null;
  assessor: string | null;
  status: string;
  completedAt: string | null;
  archived: boolean;
  progress: Progress;
}

export interface Evidence {
  id: number;
  entityType: string;
  entityId: number;
  kind: string;
  title: string;
  missing: boolean;
}

export interface ResponseRow {
  id: number;
  number: string;
  principal: string;
  summary: string;
  appliesTo: string;
  frequency: string | null;
  effectiveDate: string | null;
  status: ResponseStatus | null;
  justification: string | null;
  owner: string | null;
  dueDate: string | null;
  lastTested: string | null;
  updatedBy: string | null;
  updatedAt: string;
  evidence: Evidence[];
}

export interface AssessmentDetail extends Omit<AssessmentSummary, "channels"> {
  standard: { id: number; name: string; version: string };
  channels: { id: number; name: string; saqType: string | null }[];
  completedBy: string | null;
  statuses: ResponseStatus[];
  responses: ResponseRow[];
}

export const typeLabel = (type: string) => (type === "ROC" ? "Report on Compliance" : `SAQ ${type}`);
export const shortTypeLabel = (type: string) => (type === "ROC" ? "ROC" : `SAQ ${type}`);

/** Colour of each answer, in the order answers are listed. */
export const RESPONSE_COLOR: Record<ResponseStatus, string> = {
  "In Place": "green",
  "In Place with CCW": "teal",
  "Not Applicable": "gray",
  "Not Tested": "violet",
  "Not in Place": "red",
};

/** What each answer means, in our words, with the SAQ appendix it needs. */
export const RESPONSE_HELP: Record<ResponseStatus, string> = {
  "In Place": "Tested, and every part of the requirement is met.",
  "In Place with CCW": "Met with the help of a compensating control. Describe it (Appendix B).",
  "Not Applicable": "Does not apply to your environment. Explain why (Appendix C).",
  "Not Tested": "Left out of this assessment. Explain why (Appendix D).",
  "Not in Place": "Not met yet, being put in place, or needs more testing.",
};

/** The label for the explanation box, which depends on the answer. */
export const explanationLabel = (s: ResponseStatus | null) =>
  s === "In Place with CCW" ? "Compensating control" : s === "Not Applicable" ? "Why it does not apply" : s === "Not Tested" ? "Why it was not tested" : "Notes";

export const pct = (p: Progress) => (p.total ? Math.round((p.answered / p.total) * 100) : 0);

/** Sections of a stacked progress bar: one per answer, then what is still unanswered. */
export const barSections = (p: Progress) =>
  RESPONSE_STATUSES.filter((s) => p.byStatus[s]).map((s) => ({ status: s, value: (p.byStatus[s] / Math.max(1, p.total)) * 100, count: p.byStatus[s], color: RESPONSE_COLOR[s] }));
