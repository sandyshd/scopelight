// End-to-end smoke test. Usage: BASE_URL=http://localhost:8080 CHROME=/usr/bin/google-chrome node e2e/smoke.mjs
import { chromium } from "playwright-core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:8080";
const PW = process.env.DEMO_PASSWORD ?? "DemoPass2026!";
const SHOTS = process.env.SHOTS ?? "e2e/screenshots";
const tmp = (name) => path.join(os.tmpdir(), name); // files to upload
fs.mkdirSync(SHOTS, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
let failures = 0;
const step = async (name, fn) => {
  try {
    await fn();
    console.log("PASS", name);
  } catch (e) {
    failures++;
    console.log("FAIL", name, "-", e.message.split("\n").slice(0, 3).join(" | "));
  }
};

/** Find an input by its label text, ignoring the required-field asterisk. */
const field = (p, label) =>
  p.getByLabel(new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( \\*)?$`)).and(p.locator("input, textarea"));

/** Screenshot without toast notifications in the way. */
async function shot(p, name, fullPage = false) {
  const style = await p.addStyleTag({ content: ".mantine-Notifications-root{display:none!important}" });
  await p.screenshot({ path: `${SHOTS}/${name}`, fullPage });
  await style.evaluate((el) => el.remove());
}

async function signIn(email, { shot } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => {
    failures++;
    console.log("PAGE ERROR", String(e));
  });
  await p.goto(BASE + "/");
  await p.waitForSelector("text=Demo accounts");
  if (shot) await p.screenshot({ path: `${SHOTS}/${shot}` });
  await field(p, "Email").fill(email);
  await field(p, "Password").fill(PW);
  await p.click("button[type=submit]:has-text('Sign in')");
  return p;
}

/** Pick an option in a Mantine Select or MultiSelect by its label. `within` narrows the field to a dialog or drawer. */
async function choose(p, label, option, within = p) {
  await field(within, label).click();
  await p.getByRole("option", { name: option, exact: true }).click();
}

// Merchant admin journey
const p = await signIn("merchant@barclays.demo", { shot: "login.png" });
await step("dashboard loads with 12 areas", async () => {
  await p.waitForSelector("text=Compliance by area");
  await p.waitForSelector(".area-row");
  const n = await p.locator(".area-row").count();
  if (n !== 12) throw new Error(`expected 12 areas, got ${n}`);
  await p.waitForTimeout(400);
  await shot(p, "dashboard.png", true);
});
await step("dashboard shows assessment progress", async () => {
  await p.waitForSelector(".assessment-card >> text=SAQ B-IP");
});
await step("global search finds records (Ctrl+K)", async () => {
  await p.keyboard.press("Control+k");
  const input = p.locator("input[placeholder^='Search records']");
  try {
    await input.waitFor();
    await input.fill("Branch 014");
    await p.waitForSelector("text=Branch 014 switch", { timeout: 8000 });
    await shot(p, "command-palette.png");
  } finally {
    await p.keyboard.press("Escape");
    await input.waitFor({ state: "hidden" }).catch(() => undefined);
  }
});
const stamp = Date.now();
const riskName = `E2E risk ${stamp}`;
await step("create a risk with links", async () => {
  await p.click("nav >> text=Risks");
  await p.click("a:has-text('Add risk')");
  await field(p, "Risk").fill(riskName);
  await choose(p, "Rating", "High");
  await field(p, "Risk owner").fill("E2E tester");
  await field(p, "Assets").click();
  await p.getByRole("option").first().click();
  await p.keyboard.press("Escape");
  await shot(p, "record-form.png");
  await p.click("button[type=submit]");
  await p.waitForSelector(`h1:has-text("${riskName}")`);
  await p.waitForSelector("text=Risk added.");
});
await step("attach evidence to the risk", async () => {
  fs.writeFileSync(tmp("e2e-evidence.txt"), "evidence");
  await p.getByRole("tab", { name: /Documents/ }).click();
  await p.setInputFiles("input[type=file]", tmp("e2e-evidence.txt"));
  await p.waitForSelector("text=e2e-evidence.txt");
});
await step("comment on the risk", async () => {
  await p.getByRole("tab", { name: /Comments/ }).click();
  await p.fill("textarea[aria-label=Comment]", "Raised during E2E test");
  await p.click("button:has-text('Post comment')");
  await p.waitForSelector("text=Raised during E2E test");
});
await step("edit and resolve the risk", async () => {
  await p.getByRole("link", { name: "Edit" }).click();
  await choose(p, "Status", "Resolved");
  await field(p, "Resolution").fill("Fixed");
  await p.click("button:has-text('Save changes')");
  await p.waitForSelector("dt:has-text('Resolved')");
  await p.waitForTimeout(300);
  await shot(p, "record-detail.png");
});
await step("activity timeline shows the history", async () => {
  await p.getByRole("tab", { name: "Activity" }).click();
  await p.waitForSelector("text=Upload");
  await p.waitForSelector("text=Comment");
});
await step("search the risk register", async () => {
  await p.click("nav >> text=Risks");
  await p.fill("input[placeholder='Search risks']", "E2E risk");
  await p.waitForSelector(`table >> text=${riskName}`);
});
await step("bulk upload assets from CSV", async () => {
  const csv = `Asset name,Asset type,Location,P2PE capable\nE2E PIN pad A ${stamp},PIN pad,Branch 014 - Canary Wharf,Yes\nE2E PIN pad B ${stamp},PIN pad,Branch 027 - Leeds Briggate,No\n`;
  fs.writeFileSync(tmp("e2e-assets.csv"), csv);
  await p.goto(BASE + "/r/assets/upload");
  await p.click("button:has-text('I already have a file')");
  await p.setInputFiles("input[type=file]", tmp("e2e-assets.csv"));
  await p.click("button:has-text('Check file')");
  await p.waitForSelector("text=All 2 rows are valid");
  await shot(p, "bulk-upload.png");
  await p.click("button:has-text('Import 2 assets')");
  await p.waitForSelector("text=Imported 2 assets");
});
await step("export register to Excel", async () => {
  await p.goto(BASE + "/r/assets");
  await p.waitForSelector("table tbody tr a");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("button:has-text('Export')")]);
  if (!(await dl.suggestedFilename()).endsWith(".xlsx")) throw new Error("not xlsx");
  await shot(p, "register-list.png");
});
await step("bulk archive and restore from the register", async () => {
  await p.fill("input[placeholder='Search assets']", String(stamp));
  await p.waitForURL(new RegExp(`q=${stamp}`));
  await p.waitForFunction(() => document.querySelectorAll("table tbody tr").length === 2);
  await p.getByLabel("Select all rows on this page").check();
  await p.waitForSelector("text=2 selected");
  await p.click("button:has-text('Archive')");
  await p.waitForSelector("text=2 assets archived.");
  await p.getByText("Archived", { exact: true }).click();
  await p.waitForSelector(`table >> text=E2E PIN pad A ${stamp}`);
  await p.getByLabel("Select all rows on this page").check();
  await p.click("button:has-text('Restore')");
  await p.waitForSelector("text=2 assets restored.");
});
await step("archive and restore a record", async () => {
  await p.goto(BASE + "/r/policies");
  await p.click("table tbody tr >> nth=0 >> a");
  await p.click("button:has-text('More')");
  await p.getByRole("menuitem", { name: "Archive" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Archive" }).click();
  await p.waitForSelector("text=Policy archived.");
  await p.click("button:has-text('More')");
  await p.getByRole("menuitem", { name: "Restore" }).click();
  await p.waitForSelector("text=Policy restored.");
  await p.getByRole("link", { name: "Edit" }).waitFor();
});
await step("a policy lists the PCI DSS requirements it covers", async () => {
  await p.goto(BASE + "/r/policies");
  await p.click("table tbody tr a:has-text('Information security policy')");
  await p.waitForSelector("dd >> text=12.1.1");
});
const saqName = `E2E SAQ A ${stamp}`;
await step("start an SAQ A assessment for the online channel", async () => {
  await p.click("nav >> text=Assessments");
  await p.waitForSelector("table >> text=SAQ B-IP");
  await p.click("button:has-text('Start assessment')");
  const dialog = p.getByRole("dialog");
  await choose(p, "SAQ type", "SAQ A · 1 channel", dialog);
  await dialog.getByRole("textbox", { name: "Name" }).fill(saqName);
  await dialog.getByRole("button", { name: "Start assessment" }).click();
  await p.waitForSelector(`h1:has-text("${saqName}")`);
  await p.waitForSelector("text=0 of 27 requirements answered");
});
await step("Not Applicable needs an explanation; evidence can be linked", async () => {
  await p.click("table tbody tr:has-text('9.4.1')");
  const drawer = p.getByRole("dialog");
  await drawer.getByRole("radio", { name: /^Not Applicable/ }).click();
  await drawer.getByRole("button", { name: "Save", exact: true }).click();
  await drawer.getByText("needs an explanation").waitFor();
  await drawer.getByRole("textbox", { name: /Why it does not apply/ }).fill("No media with card data is kept");
  await drawer.getByRole("button", { name: "Save", exact: true }).click();
  await p.waitForSelector("text=9.4.1 saved.");
  await choose(p, "Choose a record", "Access control policy", drawer);
  await drawer.getByRole("button", { name: "Add evidence" }).click();
  await drawer.getByRole("link", { name: "Access control policy" }).waitFor();
  await shot(p, "assessment-response.png");
});
await step("answer every requirement, complete the SAQ and export it", async () => {
  const drawer = p.getByRole("dialog");
  await p.keyboard.press("Escape");
  await p.click("table tbody tr >> nth=0");
  for (let i = 0; i < 27; i++) {
    const title = await drawer.locator(".mantine-Drawer-title").innerText();
    const answer = drawer.getByRole("radiogroup", { name: "Response" });
    if ((await answer.getByRole("radio", { checked: true }).count()) === 0) await answer.getByRole("radio", { name: /^In Place\s*Tested/ }).click();
    const next = drawer.getByRole("button", { name: "Save and next" });
    if (!(await next.count())) {
      await drawer.getByRole("button", { name: "Save", exact: true }).click();
      break;
    }
    await next.click();
    await p.waitForFunction((t) => document.querySelector(".mantine-Drawer-title")?.textContent !== t, title);
  }
  await p.waitForSelector("text=27 of 27 requirements answered");
  await p.keyboard.press("Escape");
  await p.click("button:has-text('Mark as completed')");
  await p.getByRole("dialog").getByRole("button", { name: "Mark as completed" }).click();
  await p.waitForSelector("text=Assessment completed.");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("button:has-text('Export to Excel')")]);
  if ((await dl.suggestedFilename()) !== `E2E-SAQ-A-${stamp}.xlsx`) throw new Error(`unexpected file ${await dl.suggestedFilename()}`);
  await p.waitForTimeout(300);
  await shot(p, "assessment.png", true);
});
await step("audit trail shows the changes", async () => {
  await p.click("nav >> text=Audit trail");
  await p.waitForSelector("td >> text=Import");
  await shot(p, "audit.png");
});
await step("users page lists accounts", async () => {
  await p.click("nav >> text=Users and access");
  await p.waitForSelector("text=analyst@barclays.demo");
  await shot(p, "users.png");
});
await step("dark mode", async () => {
  await p.evaluate(() => localStorage.setItem("scopelight.colorScheme", "dark"));
  await p.goto(BASE + "/");
  await p.waitForSelector(".area-row");
  await p.waitForTimeout(400);
  await shot(p, "dashboard-dark.png");
  await p.evaluate(() => localStorage.setItem("scopelight.colorScheme", "light"));
});

// Auditor is read only
const q = await signIn("qsa@auditco.demo");
await step("auditor sees dashboard but cannot add", async () => {
  await q.waitForSelector("text=Compliance by area");
  await q.click("nav >> text=Assets");
  await q.waitForSelector("table tbody tr a");
  if (await q.locator("text=Add asset").count()) throw new Error("auditor can add");
  if (await q.getByLabel("Select all rows on this page").count()) throw new Error("auditor can select rows");
});

await step("auditor can read an assessment but not answer it", async () => {
  await q.click("nav >> text=Assessments");
  if (await q.locator("text=Start assessment").count()) throw new Error("auditor can start an assessment");
  await q.click("table >> a:has-text('SAQ B-IP')");
  await q.click("table tbody tr >> nth=0");
  await q.getByText("Your role can view this assessment but not change it.").waitFor();
  if (await q.getByRole("button", { name: "Save and next" }).count()) throw new Error("auditor can answer");
});

// Platform admin chooses an organisation
const a = await signIn("admin@scopelight.demo");
await step("platform admin opens a merchant", async () => {
  await a.waitForSelector("text=Merchant organisations");
  await a.click("button:has-text('Open') >> nth=0");
  await a.waitForSelector("text=Compliance by area");
});

// Lockout after repeated failures is enforced server-side (not exercised here to keep the demo account usable).
await b.close();
console.log(failures ? `${failures} failure(s)` : "All smoke tests passed");
process.exit(failures ? 1 : 0);
