/**
 * Tamper-Evident SHA-256 Audit Evidence Vault
 * Seals approved Jira issue state into Forge App Storage and logs drift alerts.
 */

const crypto = require("node:crypto");

function stableStringify(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
}

function buildSealPayload(issue, evaluation) {
  const fields = (issue && issue.fields) || {};
  return {
    issueKey: evaluation.issueKey,
    summary: evaluation.summary,
    status: evaluation.status,
    priority: evaluation.priority,
    policyProfileId: evaluation.policyProfile ? evaluation.policyProfile.id : "ISO_9001",
    score: evaluation.score,
    readyForRelease: evaluation.readyForRelease,
    reporterId: evaluation.segregationOfDuties.reporterId,
    independentApprovers: [...evaluation.segregationOfDuties.independentApprovers].sort(),
    attachmentCount: Array.isArray(fields.attachment) ? fields.attachment.length : 0,
    gateStates: evaluation.gates.map((g) => ({ id: g.id, passed: g.passed })),
  };
}

function computeCanonicalDigest(payload) {
  return crypto.createHash("sha256").update(stableStringify(payload), "utf8").digest("hex");
}

function sealKey(issueKey) {
  return `changegate:seal:${String(issueKey || "").toUpperCase()}`;
}

function driftAlertsKey(projectKey) {
  return `changegate:drift:${String(projectKey || "DEFAULT").toUpperCase()}`;
}

function projectPrefixFromIssueKey(issueKey) {
  const parts = String(issueKey || "").split("-");
  return parts.length > 1 ? parts[0].toUpperCase() : "DEFAULT";
}

async function createEvidenceSeal(issue, evaluation, store) {
  if (!store || typeof store.set !== "function") {
    throw new Error("Forge storage adapter with set(key, value) is required.");
  }
  const payload = buildSealPayload(issue, evaluation);
  const sha256 = computeCanonicalDigest(payload);
  const record = {
    sealId: `seal_${sha256.slice(0, 12)}`,
    algorithm: "SHA-256",
    sha256,
    sealedAt: new Date().toISOString(),
    payload,
  };
  await store.set(sealKey(evaluation.issueKey), record);
  return record;
}

async function verifyEvidenceSeal(issue, evaluation, store) {
  if (!store || typeof store.get !== "function") {
    throw new Error("Forge storage adapter with get(key) is required.");
  }
  const key = sealKey(evaluation.issueKey);
  const stored = await store.get(key);
  if (!stored) {
    return {
      hasSeal: false,
      verified: false,
      status: "UNSEALED",
      reason: `No evidence seal stored yet for ${evaluation.issueKey}.`,
    };
  }
  const currentPayload = buildSealPayload(issue, evaluation);
  const currentHash = computeCanonicalDigest(currentPayload);
  const matches = currentHash === stored.sha256;

  const changedFields = [];
  if (!matches) {
    for (const k of Object.keys(currentPayload)) {
      if (stableStringify(currentPayload[k]) !== stableStringify(stored.payload[k])) {
        changedFields.push(k);
      }
    }
  }

  return {
    hasSeal: true,
    verified: matches,
    status: matches ? "SEAL_INTACT" : "EVIDENCE_DRIFT_DETECTED",
    sealId: stored.sealId,
    sealedAt: stored.sealedAt,
    sealedHash: stored.sha256,
    currentHash,
    changedFields,
    reason: matches
      ? `SHA-256 evidence seal verified intact (${stored.sealId}).`
      : `Post-seal modification detected on fields: ${changedFields.join(", ")}. Re-audit and re-seal required.`,
  };
}

async function recordDriftAlert(issueKey, driftResult, store) {
  if (!store || typeof store.get !== "function" || typeof store.set !== "function") {
    return null;
  }
  const projectKey = projectPrefixFromIssueKey(issueKey);
  const key = driftAlertsKey(projectKey);
  const existing = (await store.get(key)) || [];
  const filtered = existing.filter((item) => item.issueKey !== issueKey);
  const entry = {
    issueKey,
    sealId: driftResult.sealId,
    changedFields: driftResult.changedFields || [],
    currentHash: driftResult.currentHash,
    detectedAt: new Date().toISOString(),
  };
  const updated = [entry, ...filtered].slice(0, 25);
  await store.set(key, updated);
  return entry;
}

async function getDriftAlerts(projectKey, store) {
  if (!store || typeof store.get !== "function") {
    return [];
  }
  return (await store.get(driftAlertsKey(projectKey))) || [];
}

function createMemoryStore() {
  const map = new Map();
  return {
    async get(key) {
      return map.has(key) ? map.get(key) : null;
    },
    async set(key, value) {
      map.set(key, value);
    },
  };
}

module.exports = {
  stableStringify,
  buildSealPayload,
  computeCanonicalDigest,
  createEvidenceSeal,
  verifyEvidenceSeal,
  recordDriftAlert,
  getDriftAlerts,
  createMemoryStore,
};
