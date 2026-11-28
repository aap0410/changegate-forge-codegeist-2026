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
} = require("../src/compliance-engine.js");
const {
  createEvidenceSeal,
  verifyEvidenceSeal,
  createMemoryStore,
} = require("../src/evidence-vault.js");
const {
  runEvaluateIssueGate,
  runCheckSegregation,
  runListProjectGaps,
  runSealEvidence,
  runVerifySeal,
} = require("../src/index.js");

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

test("end-to-end backend actions work against mocked Jira REST v3 API", async () => {
  const store = createMemoryStore();
  const issueReady = makeSampleIssue();
  const issueBlocked = makeSampleIssue({
    key: "ECO-105",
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

  const mockApi = {
    route(strings, ...vals) {
      return strings.reduce((acc, s, i) => acc + s + (vals[i] ?? ""), "");
    },
    asApp() {
      return {
        async requestJira(url) {
          if (url.includes("/rest/api/3/search/jql")) {
            return { ok: true, status: 200, json: async () => ({ issues: [issueReady, issueBlocked] }) };
          }
          if (url.includes("/remotelink")) {
            return { ok: true, status: 200, json: async () => [{ object: { url: "https://example.atlassian.net/wiki/spaces/SOP/1" } }] };
          }
          if (url.includes("/issue/ECO-104")) {
            return { ok: true, status: 200, json: async () => issueReady };
          }
          return { ok: false, status: 404, json: async () => ({}) };
        },
      };
    },
  };

  const gate = await runEvaluateIssueGate("ECO-104", { api: mockApi, store });
  assert.equal(gate.readyForRelease, true);

  const sod = await runCheckSegregation("ECO-104", { api: mockApi });
  assert.equal(sod.passed, true);

  const sealed = await runSealEvidence("ECO-104", { api: mockApi, store });
  assert.equal(sealed.seal.sha256.length, 64);

  const verified = await runVerifySeal("ECO-104", { api: mockApi, store });
  assert.equal(verified.verified, true);

  const portfolio = await runListProjectGaps("MFG", 25, { api: mockApi });
  assert.equal(portfolio.totalIssues, 2);
  assert.equal(portfolio.readyCount, 1);
  assert.equal(portfolio.blockedCount, 1);
  assert.equal(portfolio.rankedBlockedIssues[0].issueKey, "ECO-105");
});

test("portfolio summary aggregates gaps accurately", () => {
  const e1 = evaluateCompliance(makeSampleIssue(), []);
  const e2 = evaluateCompliance(makeSampleIssue({ key: "ECO-2", fields: { description: "Missing", attachment: [], approvers: [], comment: { comments: [] }, status: { name: "Open" } } }), []);
  const summary = summarizeProjectPortfolio([e1, e2]);
  assert.equal(summary.totalIssues, 2);
  assert.equal(summary.readyCount, 1);
  assert.equal(summary.blockedCount, 1);
  assert.ok(summary.topGaps.length > 0);
});

test("manifest.yml and public docs satisfy Codegeist requirements and zero-dash rule", () => {
  const manifest = fs.readFileSync(path.join(ROOT, "manifest.yml"), "utf8");
  assert.ok(Buffer.byteLength(manifest, "utf8") < 200 * 1024);
  assert.ok(manifest.includes("rovo:mcp:"));
  assert.ok(manifest.includes("rovo:agent:"));
  assert.ok(manifest.includes("jira:issuePanel:"));
  assert.ok(manifest.includes("jira:projectPage:"));
  assert.ok(manifest.includes("name: ChangeGate MCP"));
  assert.equal(manifest.includes("external:"), false);

  for (const fname of ["README.md", "SKILL.md", "DEVPOST_SUBMISSION_COPY.md", "MARKETPLACE_LISTING_PREP.md"]) {
    const txt = fs.readFileSync(path.join(ROOT, fname), "utf8");
    assert.equal(txt.includes("\u2014"), false, `Em-dash found in ${fname}`);
    assert.equal(txt.includes("\u2013"), false, `En-dash found in ${fname}`);
    assert.equal(txt.includes(" - "), false, `Spaced hyphen found in ${fname}`);
  }
});
