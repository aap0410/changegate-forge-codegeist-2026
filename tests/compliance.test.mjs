import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const {
  evaluateCompliance,
  evaluateSegregationOfDuties,
  summarizeProjectPortfolio,
  buildAuditDossierMarkdown,
} = require("../src/compliance-engine.js");
const {
  POLICY_PROFILES,
  setProjectPolicy,
  getProjectPolicy,
} = require("../src/policy-profiles.js");
const {
  createEvidenceSeal,
  verifyEvidenceSeal,
  getDriftAlerts,
  createMemoryStore,
} = require("../src/evidence-vault.js");
const {
  runEvaluateIssueGate,
  runCheckSegregation,
  runListProjectGaps,
  runSealEvidence,
  runVerifySeal,
  runSetComplianceProfile,
  runExportAuditDossier,
  issueUpdatedTriggerHandler,
  workflowValidatorHandler,
} = require("../src/index.js");
import { buildDemoIssuePayloads } from "../scripts/seed-jira-demo.mjs";

function makeSampleIssue(overrides = {}) {
  const base = {
    key: "ECO-104",
    fields: {
      summary: "Upgrade aerospace telemetry firmware validator",
      description: "Root cause: sensor packet parser overflow under high burst. Risk and rollback plan: blue/green toggle with zero data loss.",
      status: { name: "Ready for Release" },
      priority: { name: "High" },
      reporter: { accountId: "acct-reporter-1" },
      assignee: { accountId: "acct-dev-2" },
      labels: ["prod-change"],
      attachment: [{ id: "att-1", filename: "qa-lot-report.pdf" }],
      issuelinks: [{ id: "lnk-1" }],
      approvers: [{ accountId: "acct-qa-3" }, { accountId: "acct-sec-4" }],
      comment: {
        comments: [
          {
            author: { accountId: "acct-qa-3" },
            body: "Verification passed QA bench lot 19. Approved for release.",
          },
        ],
      },
    },
  };
  return {
    ...base,
    ...overrides,
    fields: { ...base.fields, ...(overrides.fields || {}) },
  };
}

function makeMockApi(issuesMap, remoteLinks = [{ object: { url: "https://example.atlassian.net/wiki/spaces/SOP/1" } }]) {
  return {
    route(strings, ...vals) {
      return strings.reduce((acc, s, i) => acc + s + (vals[i] ?? ""), "");
    },
    asApp() {
      return {
        async requestJira(url) {
          if (url.includes("/rest/api/3/search/jql")) {
            return { ok: true, status: 200, json: async () => ({ issues: Object.values(issuesMap) }) };
          }
          if (url.includes("/remotelink")) {
            return { ok: true, status: 200, json: async () => remoteLinks };
          }
          for (const [k, v] of Object.entries(issuesMap)) {
            if (url.includes(`/issue/${k}`)) {
              return { ok: true, status: 200, json: async () => v };
            }
          }
          return { ok: false, status: 404, json: async () => ({}) };
        },
      };
    },
  };
}

test("passing High priority ECO passes all 6 gates with score 100", () => {
  const issue = makeSampleIssue();
  const res = evaluateCompliance(issue, [{ object: { url: "https://site.atlassian.net/wiki/spaces/SOP/1" } }]);
  assert.equal(res.score, 100);
  assert.equal(res.readyForRelease, true);
  assert.equal(res.complianceStatus, "AUDIT_READY");
  assert.equal(res.missing.length, 0);
  assert.equal(res.segregationOfDuties.independentApprovers.length, 2);
});

test("catches Segregation of Duties violation when reporter self-approves", () => {
  const issue = makeSampleIssue({
    key: "CAPA-22",
    fields: {
      priority: { name: "Medium" },
      labels: [],
      approvers: [{ accountId: "acct-reporter-1" }],
      comment: { comments: [] },
      status: { name: "In Review" },
    },
  });
  const sod = evaluateSegregationOfDuties(issue);
  assert.equal(sod.passed, false);
  assert.equal(sod.selfApproved, true);

  const evalRes = evaluateCompliance(issue, []);
  assert.equal(evalRes.readyForRelease, false);
  assert.ok(evalRes.missing.some((m) => m.id === "SEGREGATION_OF_DUTIES"));
});

test("High/Critical issue requires 2 distinct independent reviewers", () => {
  const issue = makeSampleIssue({
    key: "ECO-209",
    fields: {
      priority: { name: "Critical" },
      approvers: [{ accountId: "acct-qa-3" }],
      comment: { comments: [] },
      status: { name: "In Review" },
    },
  });
  const evalRes = evaluateCompliance(issue, []);
  assert.equal(evalRes.readyForRelease, false);
  assert.ok(evalRes.missing.some((m) => m.id === "DUAL_REVIEW_HIGH_RISK"));
});

test("Industry policy profiles dynamically adjust Medium-priority dual review rules", async () => {
  const store = createMemoryStore();
  const mediumSingleApprover = makeSampleIssue({
    key: "ECO-301",
    fields: {
      priority: { name: "Medium" },
      labels: [],
      approvers: [{ accountId: "acct-qa-3" }],
      comment: { comments: [] },
    },
  });

  const isoRes = evaluateCompliance(mediumSingleApprover, [], POLICY_PROFILES.ISO_9001);
  assert.equal(isoRes.readyForRelease, true);

  const aeroRes = evaluateCompliance(mediumSingleApprover, [], POLICY_PROFILES.AS9100_AEROSPACE);
  assert.equal(aeroRes.readyForRelease, false);
  assert.ok(aeroRes.missing.some((m) => m.id === "DUAL_REVIEW_HIGH_RISK"));

  const autoRes = evaluateCompliance(mediumSingleApprover, [], POLICY_PROFILES.IATF_16949_AUTO);
  assert.equal(autoRes.readyForRelease, false);

  const socRes = evaluateCompliance(mediumSingleApprover, [], POLICY_PROFILES.SOC2_TYPE_II);
  assert.equal(socRes.readyForRelease, true);

  await setProjectPolicy("ECO", "AS9100_AEROSPACE", store);
  const loaded = await getProjectPolicy("ECO", store);
  assert.equal(loaded.id, "AS9100_AEROSPACE");
});

test("SHA-256 evidence seal detects post-approval scope drift", async () => {
  const store = createMemoryStore();
  const issue = makeSampleIssue();
  const eval1 = evaluateCompliance(issue, []);
  const seal = await createEvidenceSeal(issue, eval1, store);
  assert.equal(seal.algorithm, "SHA-256");
  assert.equal(seal.sha256.length, 64);

  const okCheck = await verifyEvidenceSeal(issue, eval1, store);
  assert.equal(okCheck.verified, true);
  assert.equal(okCheck.status, "SEAL_INTACT");

  const mutatedIssue = makeSampleIssue({
    fields: { summary: "Silent post-approval scope expansion" },
  });
  const eval2 = evaluateCompliance(mutatedIssue, []);
  const driftCheck = await verifyEvidenceSeal(mutatedIssue, eval2, store);
  assert.equal(driftCheck.verified, false);
  assert.equal(driftCheck.status, "EVIDENCE_DRIFT_DETECTED");
  assert.ok(driftCheck.changedFields.includes("summary"));
});

test("issueUpdatedTriggerHandler logs drift alerts for tampered sealed issues and ignores unsealed ones", async () => {
  const store = createMemoryStore();
  const issue = makeSampleIssue({ key: "ECO-104" });
  const unsealedIssue = makeSampleIssue({ key: "ECO-999" });
  const issuesMap = { "ECO-104": issue, "ECO-999": unsealedIssue };
  const mockApi = makeMockApi(issuesMap);

  const noop = await issueUpdatedTriggerHandler({ issue: { key: "ECO-999" } }, { api: mockApi, store });
  assert.equal(noop.checked, true);
  assert.equal(noop.driftDetected, false);
  assert.equal(noop.hasSeal, false);

  await runSealEvidence("ECO-104", { api: mockApi, store });
  issuesMap["ECO-104"] = makeSampleIssue({ key: "ECO-104", fields: { summary: "Modified silently after approval" } });

  const trigRes = await issueUpdatedTriggerHandler({ issue: { key: "ECO-104" } }, { api: mockApi, store });
  assert.equal(trigRes.checked, true);
  assert.equal(trigRes.driftDetected, true);
  assert.ok(trigRes.alert.changedFields.includes("summary"));

  const alerts = await getDriftAlerts("ECO", store);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].issueKey, "ECO-104");
});

test("end-to-end backend actions cover all 7 MCP/Rovo tools against mocked Jira REST v3 API", async () => {
  const store = createMemoryStore();
  const issueReady = makeSampleIssue({ key: "MFG-104" });
  const issueBlocked = makeSampleIssue({
    key: "MFG-105",
    fields: {
      summary: "Unverified hotfix without RCA or approval",
      description: "Quick tweak",
      attachment: [],
      issuelinks: [],
      approvers: [],
      comment: { comments: [] },
      status: { name: "Open" },
    },
  });
  const mockApi = makeMockApi({ "MFG-104": issueReady, "MFG-105": issueBlocked });

  const prof = await runSetComplianceProfile("MFG", "SOC2_TYPE_II", { api: mockApi, store });
  assert.equal(prof.id, "SOC2_TYPE_II");

  const gate = await runEvaluateIssueGate("MFG-104", { api: mockApi, store });
  assert.equal(gate.readyForRelease, true);
  assert.equal(gate.policyProfile.id, "SOC2_TYPE_II");

  const sod = await runCheckSegregation("MFG-104", { api: mockApi, store });
  assert.equal(sod.passed, true);

  const sealed = await runSealEvidence("MFG-104", { api: mockApi, store });
  assert.equal(sealed.seal.sha256.length, 64);

  const verified = await runVerifySeal("MFG-104", { api: mockApi, store });
  assert.equal(verified.verified, true);

  const dossier = await runExportAuditDossier("MFG-104", { api: mockApi, store });
  assert.ok(dossier.markdown.includes("ChangeGate Audit Compliance Certificate: MFG-104"));
  assert.ok(dossier.markdown.includes("SEAL_INTACT"));

  const portfolio = await runListProjectGaps("MFG", 25, { api: mockApi, store });
  assert.equal(portfolio.totalIssues, 2);
  assert.equal(portfolio.readyCount, 1);
  assert.equal(portfolio.blockedCount, 1);
  assert.equal(portfolio.rankedBlockedIssues[0].issueKey, "MFG-105");
});

test("portfolio summary and dossier builder generate deterministic outputs", () => {
  const e1 = evaluateCompliance(makeSampleIssue(), []);
  const e2 = evaluateCompliance(makeSampleIssue({ key: "ECO-2", fields: { description: "Missing", attachment: [], approvers: [], comment: { comments: [] }, status: { name: "Open" } } }), []);
  const summary = summarizeProjectPortfolio([e1, e2]);
  assert.equal(summary.totalIssues, 2);
  assert.equal(summary.readyCount, 1);
  assert.equal(summary.blockedCount, 1);
  assert.ok(summary.topGaps.length > 0);

  const md = buildAuditDossierMarkdown(e1, { hasSeal: false });
  assert.ok(md.includes("UNSEALED"));
});

test("workflowValidatorHandler allows compliant issues and blocks gaps or post-seal drift", async () => {
  const store = createMemoryStore();
  const ready = makeSampleIssue({ key: "REL-101" });
  const incomplete = makeSampleIssue({
    key: "REL-102",
    fields: {
      description: "Incomplete change missing verification",
      attachment: [],
      approvers: [],
      comment: { comments: [] },
    },
  });
  const map = { "REL-101": ready, "REL-102": incomplete };
  const mockApi = makeMockApi(map);

  const allowRes = await workflowValidatorHandler({ issue: { key: "REL-101" } }, { api: mockApi, store });
  assert.equal(allowRes.result, true);

  const blockGap = await workflowValidatorHandler({ issue: { key: "REL-102" } }, { api: mockApi, store });
  assert.equal(blockGap.result, false);
  assert.ok(blockGap.errorMessage.includes("Blocked by ChangeGate (REL-102"));

  await runSealEvidence("REL-101", { api: mockApi, store });
  map["REL-101"] = makeSampleIssue({ key: "REL-101", fields: { summary: "Edited after seal!" } });
  const blockDrift = await workflowValidatorHandler({ issue: { key: "REL-101" } }, { api: mockApi, store });
  assert.equal(blockDrift.result, false);
  assert.ok(blockDrift.errorMessage.includes("EVIDENCE_DRIFT_DETECTED"));
});

test("buildDemoIssuePayloads creates 3 valid Jira ADF demo scenarios", () => {
  const items = buildDemoIssuePayloads("aero");
  assert.equal(items.length, 3);
  assert.equal(items[0].fields.project.key, "AERO");
  assert.equal(items[0].fields.priority.name, "High");
  assert.equal(items[1].scenario, "sod_self_approval_violation");
  assert.equal(items[2].fields.priority.name, "Critical");
  for (const item of items) {
    assert.equal(item.fields.description.type, "doc");
    assert.equal(item.fields.description.version, 1);
  }
});

test("manifest.yml, docs site HTML, and all Markdown files satisfy Codegeist requirements and zero-dash rule", () => {
  const manifest = fs.readFileSync(path.join(ROOT, "manifest.yml"), "utf8");
  assert.ok(Buffer.byteLength(manifest, "utf8") < 200 * 1024);
  assert.ok(manifest.includes("rovo:mcp:"));
  assert.ok(manifest.includes("rovo:agent:"));
  assert.ok(manifest.includes("trigger:"));
  assert.ok(manifest.includes("avi:jira:updated:issue"));
  assert.ok(manifest.includes("jira:workflowValidator:"));
  assert.ok(manifest.includes("macro:"));
  assert.ok(manifest.includes("jira:issuePanel:"));
  assert.ok(manifest.includes("jira:projectPage:"));
  assert.ok(manifest.includes("set-compliance-profile"));
  assert.ok(manifest.includes("export-audit-dossier"));
  assert.equal(manifest.includes("external:"), false);

  const checkedFiles = [
    "README.md",
    "SKILL.md",
    "DEVPOST_SUBMISSION_COPY.md",
    "MARKETPLACE_LISTING_PREP.md",
    "docs/index.html",
    "docs/demo.html",
    "docs/privacy.html",
    "docs/support.html",
  ];
  for (const fname of checkedFiles) {
    const txt = fs.readFileSync(path.join(ROOT, fname), "utf8");
    assert.equal(txt.includes("\u2014"), false, `Em-dash found in ${fname}`);
    assert.equal(txt.includes("\u2013"), false, `En-dash found in ${fname}`);
    assert.equal(txt.includes(" - "), false, `Spaced hyphen found in ${fname}`);
  }
});
