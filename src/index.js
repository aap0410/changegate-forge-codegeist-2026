/**
 * Atlassian Forge Backend Entrypoint
 * Exposes UI Kit Resolver functions plus 5 Rovo / MCP Compliance Actions.
 */

const api = require("@forge/api");
const Resolver = require("@forge/resolver").default || require("@forge/resolver");
const {
  evaluateCompliance,
  evaluateSegregationOfDuties,
  summarizeProjectPortfolio,
} = require("./compliance-engine");
const {
  createEvidenceSeal,
  verifyEvidenceSeal,
  createMemoryStore,
} = require("./evidence-vault");

const ISSUE_FIELDS = [
  "summary",
  "description",
  "status",
  "priority",
  "reporter",
  "assignee",
  "comment",
  "attachment",
  "issuelinks",
  "labels",
  "approvers",
].join(",");

async function fetchJiraIssueAndLinks(issueKey, clientApi = api) {
  const routeFn = clientApi.route;
  const jira = clientApi.asApp();
  const issueRes = await jira.requestJira(
    routeFn`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`,
    { headers: { Accept: "application/json" } },
  );
  if (!issueRes.ok) {
    throw new Error(`Jira API returned ${issueRes.status} for issue ${issueKey}`);
  }
  const issue = await issueRes.json();

  let remoteLinks = [];
  try {
    const linkRes = await jira.requestJira(
      routeFn`/rest/api/3/issue/${issueKey}/remotelink`,
      { headers: { Accept: "application/json" } },
    );
    if (linkRes.ok) {
      remoteLinks = await linkRes.json();
    }
  } catch {
    remoteLinks = [];
  }
  return { issue, remoteLinks };
}

function getStorageAdapter(clientApi = api) {
  if (clientApi && clientApi.storage) {
    return clientApi.storage;
  }
  return createMemoryStore();
}

async function runEvaluateIssueGate(issueKey, deps = {}) {
  const clientApi = deps.api || api;
  const store = deps.store || getStorageAdapter(clientApi);
  const { issue, remoteLinks } = await fetchJiraIssueAndLinks(issueKey, clientApi);
  const evaluation = evaluateCompliance(issue, remoteLinks);
  const sealStatus = await verifyEvidenceSeal(issue, evaluation, store);
  return { ...evaluation, sealStatus };
}

async function runCheckSegregation(issueKey, deps = {}) {
  const clientApi = deps.api || api;
  const { issue } = await fetchJiraIssueAndLinks(issueKey, clientApi);
  return {
    issueKey: issue.key,
    summary: (issue.fields && issue.fields.summary) || "",
    ...evaluateSegregationOfDuties(issue),
  };
}

async function runListProjectGaps(projectKey, maxResults = 25, deps = {}) {
  const clientApi = deps.api || api;
  const limit = Math.min(Math.max(Number(maxResults) || 25, 1), 50);
  const routeFn = clientApi.route;
  const jira = clientApi.asApp();
  const jql = `project = "${String(projectKey).replaceAll('"', "")}" ORDER BY updated DESC`;
  const res = await jira.requestJira(
    routeFn`/rest/api/3/search/jql?jql=${jql}&maxResults=${limit}&fields=${ISSUE_FIELDS}`,
    { headers: { Accept: "application/json" } },
  );
  if (!res.ok) {
    throw new Error(`Jira search failed (${res.status}) for project ${projectKey}`);
  }
  const data = await res.json();
  const issues = Array.isArray(data.issues) ? data.issues : [];
  const evaluations = issues.map((iss) => evaluateCompliance(iss, []));
  return {
    projectKey,
    ...summarizeProjectPortfolio(evaluations),
  };
}

async function runSealEvidence(issueKey, deps = {}) {
  const clientApi = deps.api || api;
  const store = deps.store || getStorageAdapter(clientApi);
  const { issue, remoteLinks } = await fetchJiraIssueAndLinks(issueKey, clientApi);
  const evaluation = evaluateCompliance(issue, remoteLinks);
  const seal = await createEvidenceSeal(issue, evaluation, store);
  return {
    issueKey: evaluation.issueKey,
    score: evaluation.score,
    readyForRelease: evaluation.readyForRelease,
    seal,
  };
}

async function runVerifySeal(issueKey, deps = {}) {
  const clientApi = deps.api || api;
  const store = deps.store || getStorageAdapter(clientApi);
  const { issue, remoteLinks } = await fetchJiraIssueAndLinks(issueKey, clientApi);
  const evaluation = evaluateCompliance(issue, remoteLinks);
  return {
    issueKey: evaluation.issueKey,
    ...(await verifyEvidenceSeal(issue, evaluation, store)),
  };
}

// Forge UI Kit Resolver bindings
const resolver = new Resolver();

resolver.define("getIssueCompliance", async ({ context }) => {
  const issueKey = context && context.extension && context.extension.issue && context.extension.issue.key;
  if (!issueKey) throw new Error("Missing issue key in Forge context.");
  return runEvaluateIssueGate(issueKey);
});

resolver.define("sealIssueEvidence", async ({ context }) => {
  const issueKey = context && context.extension && context.extension.issue && context.extension.issue.key;
  if (!issueKey) throw new Error("Missing issue key in Forge context.");
  return runSealEvidence(issueKey);
});

resolver.define("verifyIssueSeal", async ({ context }) => {
  const issueKey = context && context.extension && context.extension.issue && context.extension.issue.key;
  if (!issueKey) throw new Error("Missing issue key in Forge context.");
  return runVerifySeal(issueKey);
});

resolver.define("getProjectAuditOverview", async ({ context }) => {
  const projectKey = context && context.extension && context.extension.project && context.extension.project.key;
  if (!projectKey) throw new Error("Missing project key in Forge context.");
  return runListProjectGaps(projectKey, 25);
});

// Rovo Agent & MCP Action Handlers
const evaluateIssueGateHandler = async (payload) => runEvaluateIssueGate(payload.issueKey);
const checkSegregationHandler = async (payload) => runCheckSegregation(payload.issueKey);
const listProjectGapsHandler = async (payload) => runListProjectGaps(payload.projectKey, payload.maxResults);
const sealEvidenceHandler = async (payload) => runSealEvidence(payload.issueKey);
const verifySealHandler = async (payload) => runVerifySeal(payload.issueKey);

module.exports = {
  resolverHandler: resolver.getDefinitions(),
  evaluateIssueGateHandler,
  checkSegregationHandler,
  listProjectGapsHandler,
  sealEvidenceHandler,
  verifySealHandler,
  runEvaluateIssueGate,
  runCheckSegregation,
  runListProjectGaps,
  runSealEvidence,
  runVerifySeal,
};
