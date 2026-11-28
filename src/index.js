/**
 * Atlassian Forge Backend Entrypoint
 * Exposes UI Kit Resolver functions, Jira Issue Update Trigger Watchdog,
 * and 7 Rovo / MCP Compliance Actions.
 */

const api = require("@forge/api");
const Resolver = require("@forge/resolver").default || require("@forge/resolver");
const {
  evaluateCompliance,
  evaluateSegregationOfDuties,
  summarizeProjectPortfolio,
  buildAuditDossierMarkdown,
} = require("./compliance-engine");
const {
  createEvidenceSeal,
  verifyEvidenceSeal,
  recordDriftAlert,
  getDriftAlerts,
  createMemoryStore,
} = require("./evidence-vault");
const {
  getProjectPolicy,
  setProjectPolicy,
  listPolicyProfiles,
} = require("./policy-profiles");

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

function projectPrefixFromIssueKey(issueKey) {
  const parts = String(issueKey || "").split("-");
  return parts.length > 1 ? parts[0].toUpperCase() : "DEFAULT";
}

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
  const policy = await getProjectPolicy(projectPrefixFromIssueKey(issueKey), store);
  const evaluation = evaluateCompliance(issue, remoteLinks, policy);
  const sealStatus = await verifyEvidenceSeal(issue, evaluation, store);
  return { ...evaluation, sealStatus };
}

async function runCheckSegregation(issueKey, deps = {}) {
  const clientApi = deps.api || api;
  const store = deps.store || getStorageAdapter(clientApi);
  const { issue } = await fetchJiraIssueAndLinks(issueKey, clientApi);
  const policy = await getProjectPolicy(projectPrefixFromIssueKey(issueKey), store);
  return {
    issueKey: issue.key,
    summary: (issue.fields && issue.fields.summary) || "",
    policyProfileId: policy.id,
    ...evaluateSegregationOfDuties(issue, policy),
  };
}

async function runListProjectGaps(projectKey, maxResults = 25, deps = {}) {
  const clientApi = deps.api || api;
  const store = deps.store || getStorageAdapter(clientApi);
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
  const policy = await getProjectPolicy(projectKey, store);
  const evaluations = issues.map((iss) => evaluateCompliance(iss, [], policy));
  const driftAlerts = await getDriftAlerts(projectKey, store);
  return {
    projectKey,
    activePolicy: policy,
    availablePolicies: listPolicyProfiles(),
    driftAlerts,
    ...summarizeProjectPortfolio(evaluations),
  };
}

async function runSealEvidence(issueKey, deps = {}) {
  const clientApi = deps.api || api;
  const store = deps.store || getStorageAdapter(clientApi);
  const { issue, remoteLinks } = await fetchJiraIssueAndLinks(issueKey, clientApi);
  const policy = await getProjectPolicy(projectPrefixFromIssueKey(issueKey), store);
  const evaluation = evaluateCompliance(issue, remoteLinks, policy);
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
  const policy = await getProjectPolicy(projectPrefixFromIssueKey(issueKey), store);
  const evaluation = evaluateCompliance(issue, remoteLinks, policy);
  return {
    issueKey: evaluation.issueKey,
    ...(await verifyEvidenceSeal(issue, evaluation, store)),
  };
}

async function runSetComplianceProfile(projectKey, profileId, deps = {}) {
  const clientApi = deps.api || api;
  const store = deps.store || getStorageAdapter(clientApi);
  return setProjectPolicy(projectKey, profileId, store);
}

async function runExportAuditDossier(issueKey, deps = {}) {
  const result = await runEvaluateIssueGate(issueKey, deps);
  return {
    issueKey: result.issueKey,
    complianceStatus: result.complianceStatus,
    score: result.score,
    markdown: buildAuditDossierMarkdown(result, result.sealStatus),
  };
}

async function issueUpdatedTriggerHandler(event, deps = {}) {
  const issueKey = event && event.issue && event.issue.key;
  if (!issueKey) {
    return { checked: false, reason: "Missing issue key in trigger event." };
  }
  const clientApi = deps.api || api;
  const store = deps.store || getStorageAdapter(clientApi);
  const verification = await runVerifySeal(issueKey, { api: clientApi, store });
  if (verification.hasSeal && !verification.verified) {
    const alert = await recordDriftAlert(issueKey, verification, store);
    return { checked: true, driftDetected: true, alert };
  }
  return {
    checked: true,
    driftDetected: false,
    hasSeal: verification.hasSeal,
    status: verification.status,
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

resolver.define("exportIssueDossier", async ({ context }) => {
  const issueKey = context && context.extension && context.extension.issue && context.extension.issue.key;
  if (!issueKey) throw new Error("Missing issue key in Forge context.");
  return runExportAuditDossier(issueKey);
});

resolver.define("getProjectAuditOverview", async ({ context }) => {
  const projectKey = context && context.extension && context.extension.project && context.extension.project.key;
  if (!projectKey) throw new Error("Missing project key in Forge context.");
  return runListProjectGaps(projectKey, 25);
});

resolver.define("setProjectPolicyProfile", async ({ context, payload }) => {
  const projectKey = context && context.extension && context.extension.project && context.extension.project.key;
  if (!projectKey) throw new Error("Missing project key in Forge context.");
  return runSetComplianceProfile(projectKey, payload && payload.profileId);
});

async function workflowValidatorHandler(event, deps = {}) {
  const issueKey = event && event.issue && event.issue.key;
  if (!issueKey) {
    return {
      result: false,
      errorMessage: "Blocked by ChangeGate: missing issue key on workflow transition.",
    };
  }
  const evaluation = await runEvaluateIssueGate(issueKey, deps);
  if (evaluation.sealStatus && evaluation.sealStatus.hasSeal && !evaluation.sealStatus.verified) {
    const changed = (evaluation.sealStatus.changedFields || []).join(", ") || "unknown";
    return {
      result: false,
      errorMessage: `Blocked by ChangeGate (${evaluation.issueKey}): EVIDENCE_DRIFT_DETECTED on [${changed}]. Re-audit and re-seal before releasing.`,
    };
  }
  if (!evaluation.readyForRelease) {
    const missingIds = evaluation.missing.map((m) => m.id).join(", ");
    return {
      result: false,
      errorMessage: `Blocked by ChangeGate (${evaluation.issueKey}, score ${evaluation.score}/100): missing gates [${missingIds}].`,
    };
  }
  return { result: true };
}

resolver.define("getConfluenceMacroCertificate", async ({ payload }) => {
  const issueKey = payload && payload.issueKey;
  if (!issueKey) throw new Error("Provide a Jira issue key (for example ECO-104).");
  const evaluation = await runEvaluateIssueGate(issueKey);
  return {
    ...evaluation,
    markdown: buildAuditDossierMarkdown(evaluation, evaluation.sealStatus),
  };
});

// Rovo Agent, MCP Action Handlers & Event Trigger
const evaluateIssueGateHandler = async (payload) => runEvaluateIssueGate(payload.issueKey);
const checkSegregationHandler = async (payload) => runCheckSegregation(payload.issueKey);
const listProjectGapsHandler = async (payload) => runListProjectGaps(payload.projectKey, payload.maxResults);
const sealEvidenceHandler = async (payload) => runSealEvidence(payload.issueKey);
const verifySealHandler = async (payload) => runVerifySeal(payload.issueKey);
const setComplianceProfileHandler = async (payload) => runSetComplianceProfile(payload.projectKey, payload.profileId);
const exportAuditDossierHandler = async (payload) => runExportAuditDossier(payload.issueKey);

module.exports = {
  resolverHandler: resolver.getDefinitions(),
  driftWatchdogHandler: issueUpdatedTriggerHandler,
  workflowValidatorHandler,
  evaluateIssueGateHandler,
  checkSegregationHandler,
  listProjectGapsHandler,
  sealEvidenceHandler,
  verifySealHandler,
  setComplianceProfileHandler,
  exportAuditDossierHandler,
  runEvaluateIssueGate,
  runCheckSegregation,
  runListProjectGaps,
  runSealEvidence,
  runVerifySeal,
  runSetComplianceProfile,
  runExportAuditDossier,
  issueUpdatedTriggerHandler,
};
