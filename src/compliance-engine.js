/**
 * Deterministic ECO / CAPA / SOC 2 Compliance Evaluation Engine
 * Pure functions usable inside Atlassian Forge runtime and Node.js unit tests.
 */

const { resolveProfile } = require("./policy-profiles");

const HIGH_SEVERITY_NAMES = new Set(["highest", "high", "critical", "blocker", "p0", "p1"]);

function extractPlainText(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value.map(extractPlainText).filter(Boolean).join(" ");
  }
  if (typeof value === "object") {
    const parts = [];
    if (typeof value.text === "string") parts.push(value.text);
    if (Array.isArray(value.content)) parts.push(extractPlainText(value.content));
    return parts.join(" ");
  }
  return "";
}

function collectEvidenceText(issue) {
  const fields = (issue && issue.fields) || {};
  const desc = extractPlainText(fields.description);
  const comments = ((fields.comment && fields.comment.comments) || [])
    .map((c) => extractPlainText(c.body))
    .join(" ");
  const summary = String(fields.summary || "");
  return `${summary}\n${desc}\n${comments}`.trim();
}

function normalizeRemoteLinks(issue, remoteLinks = []) {
  const links = Array.isArray(remoteLinks) ? remoteLinks : [];
  const fields = (issue && issue.fields) || {};
  const text = collectEvidenceText(issue);
  const hasConfluenceRemote = links.some((lnk) => {
    const url = String((lnk && lnk.object && lnk.object.url) || (lnk && lnk.url) || "").toLowerCase();
    const title = String((lnk && lnk.object && lnk.object.title) || "").toLowerCase();
    return url.includes("/wiki/") || url.includes("confluence") || title.includes("sop") || title.includes("runbook") || title.includes("policy");
  });
  const hasTextRef = /(sop[-\s]?\d+|wi[-\s]?\d+|confluence|\/wiki\/|cap[-\s]?\d+|spec[-\s]?\d+|policy)/i.test(text);
  const hasIssueLinks = Array.isArray(fields.issuelinks) && fields.issuelinks.length > 0;
  return hasConfluenceRemote || hasTextRef || hasIssueLinks;
}

function normalizeAccountId(actor) {
  if (!actor) return null;
  if (typeof actor === "string") return actor.trim() || null;
  return actor.accountId || actor.displayName || actor.emailAddress || null;
}

function extractDistinctApprovers(issue) {
  const fields = (issue && issue.fields) || {};
  const out = new Set();

  if (Array.isArray(fields.approvers)) {
    for (const a of fields.approvers) {
      const id = normalizeAccountId(a);
      if (id) out.add(id);
    }
  }
  const comments = (fields.comment && fields.comment.comments) || [];
  for (const c of comments) {
    const body = extractPlainText(c.body);
    if (/(approved|sign[-\s]?off|qa pass|lgtm|verified by)/i.test(body)) {
      const id = normalizeAccountId(c.author);
      if (id) out.add(id);
    }
  }
  return Array.from(out);
}

function evaluateSegregationOfDuties(issue, profileOrId = "ISO_9001") {
  const profile = typeof profileOrId === "object" && profileOrId ? profileOrId : resolveProfile(profileOrId);
  const fields = (issue && issue.fields) || {};
  const reporterId = normalizeAccountId(fields.reporter);
  const assigneeId = normalizeAccountId(fields.assignee);
  const approvers = extractDistinctApprovers(issue);
  const priorityName = String((fields.priority && fields.priority.name) || "Medium").toLowerCase();
  const labels = Array.isArray(fields.labels) ? fields.labels.map((l) => String(l).toLowerCase()) : [];
  const isCritical = HIGH_SEVERITY_NAMES.has(priorityName) || labels.includes("critical") || labels.includes("capa-major") || labels.includes("prod-change");
  const isMediumOrHigher = isCritical || priorityName === "medium";

  const independentApprovers = approvers.filter((id) => id !== reporterId);
  const selfApproved = Boolean(reporterId && approvers.includes(reporterId) && independentApprovers.length === 0);
  const requiresDualReview = isCritical || (Boolean(profile.requireDualReviewOnMedium) && isMediumOrHigher);
  const requiredApprovers = requiresDualReview ? 2 : 1;
  const passed = !selfApproved && independentApprovers.length >= requiredApprovers;

  let reason = "Independent review verified.";
  if (selfApproved) {
    reason = "Segregation of Duties violation: reporter cannot be the sole approver.";
  } else if (independentApprovers.length < requiredApprovers) {
    reason = requiresDualReview
      ? `${profile.name} requires ${requiredApprovers} distinct independent reviewers (found ${independentApprovers.length}).`
      : "No independent reviewer approval found yet.";
  }

  return {
    passed,
    isCritical,
    requiresDualReview,
    requiredApprovers,
    reporterId,
    assigneeId,
    approvers,
    independentApprovers,
    selfApproved,
    reason,
  };
}

function evaluateCompliance(issue, remoteLinks = [], profileOrId = "ISO_9001") {
  const profile = typeof profileOrId === "object" && profileOrId ? profileOrId : resolveProfile(profileOrId);
  const key = (issue && issue.key) || "UNKNOWN";
  const fields = (issue && issue.fields) || {};
  const text = collectEvidenceText(issue);
  const attachments = Array.isArray(fields.attachment) ? fields.attachment : [];
  const sod = evaluateSegregationOfDuties(issue, profile);

  const hasRootCause = /(root cause|rca|5[-\s]?whys|cause analysis|trigger condition)/i.test(text);
  const hasRiskAssessment = /(risk|impact|blast radius|rollback plan|fmea|mitigation)/i.test(text);
  const hasSopReference = normalizeRemoteLinks(issue, remoteLinks);
  const hasTestEvidence = attachments.length > 0 || /(test result|verification|validated|lot pass|checksum|passed qa|ci pass|evidence:)/i.test(text);

  const gates = [
    {
      id: "ROOT_CAUSE_DOCUMENTED",
      label: "Root Cause or Change Rationale",
      passed: hasRootCause,
      weight: 20,
      remediation: "Document Root Cause Analysis (RCA) or formal change rationale in issue description or comments.",
    },
    {
      id: "RISK_ROLLBACK_ASSESSED",
      label: "Risk & Rollback Plan",
      passed: hasRiskAssessment,
      weight: 15,
      remediation: "Add Risk/Impact scope, blast radius, or rollback procedure.",
    },
    {
      id: "SOP_LINKED",
      label: "Linked SOP or Confluence Policy",
      passed: profile.requireSopLink ? hasSopReference : true,
      weight: 15,
      remediation: "Link a Confluence SOP/runbook or reference an active SOP/Policy ID.",
    },
    {
      id: "VERIFICATION_EVIDENCE",
      label: "Verification & Test Evidence",
      passed: profile.requireVerificationEvidence ? hasTestEvidence : true,
      weight: 20,
      remediation: "Attach verification evidence or log explicit test/QA pass results.",
    },
    {
      id: "SEGREGATION_OF_DUTIES",
      label: "Segregation of Duties (Reporter != Approver)",
      passed: !sod.selfApproved && sod.independentApprovers.length >= 1,
      weight: 20,
      remediation: sod.selfApproved
        ? "Replace self-approval with an independent reviewer account."
        : "Obtain approval sign-off from an account distinct from the reporter.",
    },
    {
      id: "DUAL_REVIEW_HIGH_RISK",
      label: "Multi-Reviewer Policy Gate",
      passed: sod.requiresDualReview ? sod.independentApprovers.length >= 2 : true,
      weight: 10,
      remediation: `${profile.name} requires 2 distinct independent reviewers for this risk tier.`,
    },
  ];

  const score = gates.reduce((acc, g) => acc + (g.passed ? g.weight : 0), 0);
  const missing = gates.filter((g) => !g.passed).map((g) => ({
    id: g.id,
    label: g.label,
    remediation: g.remediation,
  }));

  return {
    issueKey: key,
    summary: fields.summary || "",
    status: (fields.status && fields.status.name) || "Unknown",
    priority: (fields.priority && fields.priority.name) || "Medium",
    policyProfile: {
      id: profile.id,
      name: profile.name,
      citation: profile.citation,
    },
    readyForRelease: missing.length === 0,
    complianceStatus: missing.length === 0 ? "AUDIT_READY" : "GATED_INCOMPLETE",
    score,
    gates,
    missing,
    segregationOfDuties: sod,
    checkedAt: new Date().toISOString(),
  };
}

function summarizeProjectPortfolio(evaluations) {
  const list = Array.isArray(evaluations) ? evaluations : [];
  const total = list.length;
  const readyCount = list.filter((e) => e.readyForRelease).length;
  const sodViolations = list.filter((e) => e.segregationOfDuties && e.segregationOfDuties.selfApproved).length;
  const avgScore = total > 0 ? Math.round(list.reduce((s, e) => s + e.score, 0) / total) : 100;

  const gapCounts = new Map();
  for (const item of list) {
    for (const m of item.missing || []) {
      gapCounts.set(m.id, (gapCounts.get(m.id) || 0) + 1);
    }
  }
  const topGaps = Array.from(gapCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([gateId, count]) => ({ gateId, count }));

  return {
    totalIssues: total,
    readyCount,
    blockedCount: total - readyCount,
    sodViolations,
    averageScore: avgScore,
    topGaps,
    rankedBlockedIssues: list
      .filter((e) => !e.readyForRelease)
      .sort((a, b) => a.score - b.score)
      .map((e) => ({
        issueKey: e.issueKey,
        summary: e.summary,
        score: e.score,
        priority: e.priority,
        missingCount: e.missing.length,
        selfApproved: Boolean(e.segregationOfDuties && e.segregationOfDuties.selfApproved),
      })),
  };
}

function buildAuditDossierMarkdown(evaluation, sealStatus = null) {
  const profile = evaluation.policyProfile || { id: "ISO_9001", name: "ISO 9001 Quality Management", citation: "ISO 9001:2015 Clause 8.5.6" };
  const lines = [
    `# ChangeGate Audit Compliance Certificate: ${evaluation.issueKey}`,
    "",
    `* **Summary**: ${evaluation.summary}`,
    `* **Policy Standard**: ${profile.name} (${profile.citation})`,
    `* **Release Status**: ${evaluation.complianceStatus} (${evaluation.score}/100)`,
    `* **Issue Priority / State**: ${evaluation.priority} | ${evaluation.status}`,
    `* **Reporter Account**: ${evaluation.segregationOfDuties?.reporterId || "unknown"}`,
    `* **Independent Approvers**: ${(evaluation.segregationOfDuties?.independentApprovers || []).join(", ") || "none"}`,
    "",
    "## Gate Verification Matrix",
    ...evaluation.gates.map((g) => `* [${g.passed ? "PASS" : "MISSING"}] ${g.label} (weight ${g.weight})`),
    "",
    "## Cryptographic Evidence Seal",
  ];

  if (sealStatus && sealStatus.hasSeal) {
    lines.push(
      `* **Seal Status**: ${sealStatus.status}`,
      `* **Seal ID**: ${sealStatus.sealId}`,
      `* **Sealed At**: ${sealStatus.sealedAt}`,
      `* **SHA-256 Digest**: ${sealStatus.sealedHash}`,
      `* **Changed Fields**: ${(sealStatus.changedFields || []).join(", ") || "none"}`,
    );
  } else {
    lines.push("* **Seal Status**: UNSEALED (no snapshot recorded yet)");
  }

  lines.push("", `*Generated at ${evaluation.checkedAt} with zero external egress.*`);
  return lines.join("\n");
}

module.exports = {
  collectEvidenceText,
  evaluateSegregationOfDuties,
  evaluateCompliance,
  summarizeProjectPortfolio,
  buildAuditDossierMarkdown,
};
