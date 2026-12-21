import { prisma } from "./db.js";

// PCI compliance status: the legacy PCIComplianceStatus.aspx / PCI_Compliance_Status.rdlc graph
// had one bar per area (Payment Processor, PCI Team, Training & Awareness, PCI Request, Policies,
// Assets, Projects, QSA Report, ASV Report, Risks, Third Parties). Same areas, explicit rules.

const DAY = 86400000;
const pct = (n: number, d: number) => (d === 0 ? 0 : Math.round((n / d) * 100));
const statusOf = (score: number) => (score >= 90 ? "Compliant" : score >= 60 ? "At risk" : "Non-compliant");

export interface Area {
  key: string;
  label: string;
  register: string;
  score: number;
  status: string;
  detail: string;
}

/** The live records the status is calculated from. Reviews are newest first. */
export async function loadStatusData(orgId: number) {
  const live = { orgId, archived: false };
  const [processors, team, trainings, requests, policies, assets, projects, reviews, risks, thirdParties, channels] = await Promise.all([
    prisma.processor.findMany({ where: live }),
    prisma.teamMember.findMany({ where: live }),
    prisma.training.findMany({ where: live }),
    prisma.pciRequest.findMany({ where: live }),
    prisma.policy.findMany({ where: live }),
    prisma.asset.findMany({ where: live, select: { id: true, riskAssessmentStatus: true, assetType: true } }),
    prisma.project.findMany({ where: live }),
    prisma.review.findMany({ where: live, orderBy: { reviewDate: "desc" } }),
    prisma.risk.findMany({ where: live }),
    prisma.thirdParty.findMany({ where: live }),
    prisma.paymentChannel.findMany({ where: live }),
  ]);
  return { processors, team, trainings, requests, policies, assets, projects, reviews, risks, thirdParties, channels };
}

export type StatusData = Awaited<ReturnType<typeof loadStatusData>>;

/** Score each area, list what expires in the next 60 days and summarise the registers. */
export function computeStatus(data: StatusData, now: Date) {
  const { processors, team, trainings, requests, policies, assets, projects, reviews, risks, thirdParties, channels } = data;
  const valid = (d: Date | null) => !!d && d > now;
  const areas: Area[] = [];
  const add = (key: string, label: string, register: string, score: number, detail: string) =>
    areas.push({ key, label, register, score: Math.max(0, Math.min(100, score)), status: statusOf(score), detail });

  const chOk = channels.filter((c) => valid(c.aocExpiry) && c.saqType).length;
  add("channels", "Payment channels (SAQ / AOC)", "payment-channels", pct(chOk, channels.length), `${chOk} of ${channels.length} channels have an SAQ type and a current AOC`);

  const procOk = processors.filter((p) => p.pciCompliant && valid(p.aocExpiry)).length;
  add("processors", "Payment processors", "processors", pct(procOk, processors.length), `${procOk} of ${processors.length} processors are PCI compliant with a current AOC`);

  const hasLead = team.some((t) => t.pciRole === "PCI lead");
  add("team", "PCI team", "team", hasLead && team.length >= 2 ? 100 : team.length ? 50 : 0, hasLead ? `${team.length} members, PCI lead assigned` : "No PCI lead assigned");

  const trOk = trainings.filter((t) => t.status === "Completed" && t.completedAt && now.getTime() - t.completedAt.getTime() < 365 * DAY).length;
  add("training", "Training & awareness", "trainings", pct(trOk, trainings.length), `${trOk} of ${trainings.length} people completed training in the last 12 months`);

  const stale = requests.filter((r) => r.status === "Submitted" && now.getTime() - r.createdAt.getTime() > 30 * DAY).length;
  add("requests", "PCI requests", "pci-requests", requests.length ? 100 - pct(stale, requests.length) : 100, stale ? `${stale} requests waiting more than 30 days` : "No requests waiting more than 30 days");

  const polOk = policies.filter((p) => p.status === "Approved" && p.lastReviewed && now.getTime() - p.lastReviewed.getTime() < 365 * DAY).length;
  add("policies", "Policies", "policies", pct(polOk, policies.length), `${polOk} of ${policies.length} policies approved and reviewed within 12 months`);

  const asOk = assets.filter((a) => a.riskAssessmentStatus === "Completed").length;
  add("assets", "Assets", "assets", pct(asOk, assets.length), `${asOk} of ${assets.length} assets have a completed risk assessment`);

  const overdueProjects = projects.filter((p) => p.status !== "Completed" && p.dueDate && p.dueDate < now).length;
  add("projects", "Projects", "projects", projects.length ? 100 - pct(overdueProjects, projects.length) : 100, `${overdueProjects} of ${projects.length} projects overdue`);

  const qsa = reviews.find((r) => r.kind === "QSA");
  const qsaScore = !qsa ? 0 : qsa.result === "Pass" && valid(qsa.nextDue) ? 100 : qsa.result === "Pending" ? 50 : 0;
  add("qsa", "QSA report", "reviews", qsaScore, qsa ? `Latest: ${qsa.title} (${qsa.result})` : "No QSA review recorded");

  const asv = reviews.find((r) => r.kind === "ASV");
  const asvAge = asv?.reviewDate ? (now.getTime() - asv.reviewDate.getTime()) / DAY : Infinity;
  const asvScore = !asv || asv.result !== "Pass" ? (asv?.result === "Pending" ? 50 : 0) : asvAge <= 90 ? 100 : asvAge <= 120 ? 50 : 0;
  add("asv", "ASV scan", "reviews", asvScore, asv ? `Latest scan ${asv.reviewDate?.toISOString().slice(0, 10) ?? "undated"} (${asv.result}); quarterly scans required` : "No ASV scan recorded");

  const open = risks.filter((r) => r.status !== "RESOLVED");
  const openHigh = open.filter((r) => r.rating === "HIGH").length;
  const openMed = open.filter((r) => r.rating === "MEDIUM").length;
  const overdueRisks = open.filter((r) => r.resolveBy && r.resolveBy < now).length;
  add("risks", "Risks", "risks", 100 - openHigh * 20 - openMed * 5 - overdueRisks * 10, `${open.length} open (${openHigh} high), ${overdueRisks} past resolve-by date`);

  const tpOk = thirdParties.filter((t) => t.pciCompliant && valid(t.aocExpiry)).length;
  add("thirdParties", "Third parties", "third-parties", pct(tpOk, thirdParties.length), `${tpOk} of ${thirdParties.length} service providers have a current AOC`);

  const overall = Math.round(areas.reduce((s, a) => s + a.score, 0) / areas.length);

  // Upcoming expiries in the next 60 days
  const soon = new Date(now.getTime() + 60 * DAY);
  const inWindow = (d: Date | null) => !!d && d <= soon;
  const expiries = [
    ...channels.filter((c) => inWindow(c.aocExpiry)).map((c) => ({ what: `AOC: ${c.name}`, register: "payment-channels", id: c.id, date: c.aocExpiry })),
    ...processors.filter((p) => inWindow(p.aocExpiry)).map((p) => ({ what: `Processor AOC: ${p.name}`, register: "processors", id: p.id, date: p.aocExpiry })),
    ...thirdParties.filter((t) => inWindow(t.aocExpiry)).map((t) => ({ what: `Third party AOC: ${t.name}`, register: "third-parties", id: t.id, date: t.aocExpiry })),
    ...[qsa, asv].filter((r): r is NonNullable<typeof r> => !!r && inWindow(r.nextDue)).map((r) => ({ what: `${r.kind} due: ${r.title}`, register: "reviews", id: r.id, date: r.nextDue })),
    ...open.filter((r) => inWindow(r.resolveBy)).map((r) => ({ what: `Risk: ${r.name}`, register: "risks", id: r.id, date: r.resolveBy })),
    ...policies.filter((p) => inWindow(p.nextReview)).map((p) => ({ what: `Policy review: ${p.name}`, register: "policies", id: p.id, date: p.nextReview })),
  ].sort((a, b) => a.date!.getTime() - b.date!.getTime());

  const assetsByType: Record<string, number> = {};
  for (const a of assets) assetsByType[a.assetType] = (assetsByType[a.assetType] ?? 0) + 1;

  return {
    overall,
    overallStatus: statusOf(overall),
    areas,
    risks: {
      open: open.length,
      byRating: { HIGH: openHigh, MEDIUM: openMed, LOW: open.length - openHigh - openMed },
      overdue: overdueRisks,
    },
    totals: { assets: assets.length, channels: channels.length, policies: policies.length, thirdParties: thirdParties.length },
    assetsByType: Object.entries(assetsByType).map(([type, count]) => ({ type, count })),
    expiries: expiries.map((x) => ({ ...x, overdue: x.date! < now })),
    channels: channels.map((c) => ({ id: c.id, name: c.name, channelType: c.channelType, saqType: c.saqType, aocExpiry: c.aocExpiry, aocValid: valid(c.aocExpiry) })),
  };
}

/** The organisation's PCI compliance status, as the dashboard shows it. */
export async function complianceStatus(orgId: number, now = new Date()) {
  return computeStatus(await loadStatusData(orgId), now);
}
