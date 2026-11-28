/**
 * Browser-Native Interactive Sandbox for ChangeGate Compliance Vault
 * Uses WebCrypto SHA-256 and exact compliance gate logic matching src/compliance-engine.js.
 */

const PROFILES = {
  ISO_9001: { id: "ISO_9001", name: "ISO 9001 Quality Management", citation: "ISO 9001:2015 Clause 8.5.6 Control of Changes", dualMedium: false },
  AS9100_AEROSPACE: { id: "AS9100_AEROSPACE", name: "AS9100D Aerospace & Defense", citation: "AS9100D Clause 8.5.6 & Configuration Management", dualMedium: true },
  IATF_16949_AUTO: { id: "IATF_16949_AUTO", name: "IATF 16949 Automotive ECO", citation: "IATF 16949 Clause 8.5.6.1 Control of Changes", dualMedium: true },
  SOC2_TYPE_II: { id: "SOC2_TYPE_II", name: "SOC 2 Type II Change Control", citation: "AICPA Trust Services Criteria CC8.1", dualMedium: false },
};

const sealsByIssue = new Map();

function stableStringify(val) {
  if (val === null || typeof val !== "object") return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(stableStringify).join(",")}]`;
  return `{${Object.keys(val).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(val[k])}`).join(",")}}`;
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function readFormState() {
  const profile = PROFILES[document.getElementById("policy-select").value] || PROFILES.ISO_9001;
  const issueKey = document.getElementById("issue-key").value.trim().toUpperCase() || "ECO-104";
  const summary = document.getElementById("issue-summary").value.trim();
  const priority = document.getElementById("issue-priority").value;
  const reporter = document.getElementById("issue-reporter").value.trim();
  const approvers = document.getElementById("issue-approvers").value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const desc = document.getElementById("issue-desc").value.trim();
  return { profile, issueKey, summary, priority, reporter, approvers, desc };
}

function evaluateState(st) {
  const text = `${st.summary}\n${st.desc}`;
  const isCritical = st.priority === "High" || st.priority === "Critical";
  const isMediumOrHigher = isCritical || st.priority === "Medium";
  const requiresDual = isCritical || (st.profile.dualMedium && isMediumOrHigher);

  const independentApprovers = st.approvers.filter((a) => a !== st.reporter);
  const selfApproved = Boolean(st.reporter && st.approvers.includes(st.reporter) && independentApprovers.length === 0);

  const gates = [
    { id: "ROOT_CAUSE_DOCUMENTED", label: "Root Cause or Change Rationale", weight: 20, passed: /(root cause|rca|5[-\s]?whys|cause analysis)/i.test(text) },
    { id: "RISK_ROLLBACK_ASSESSED", label: "Risk & Rollback Plan", weight: 15, passed: /(risk|impact|blast radius|rollback|fmea|mitigation)/i.test(text) },
    { id: "SOP_LINKED", label: "Linked SOP or Confluence Policy", weight: 15, passed: /(sop[-\s]?\d+|wi[-\s]?\d+|confluence|policy)/i.test(text) },
    { id: "VERIFICATION_EVIDENCE", label: "Verification & Test Evidence", weight: 20, passed: /(verification|test result|lot report|validated|qa|checksum)/i.test(text) },
    { id: "SEGREGATION_OF_DUTIES", label: "Segregation of Duties (Reporter != Approver)", weight: 20, passed: !selfApproved && independentApprovers.length >= 1 },
    { id: "DUAL_REVIEW_HIGH_RISK", label: "Multi-Reviewer Policy Gate", weight: 10, passed: requiresDual ? independentApprovers.length >= 2 : true },
  ];

  const score = gates.reduce((acc, g) => acc + (g.passed ? g.weight : 0), 0);
  const readyForRelease = gates.every((g) => g.passed);
  return {
    ...st,
    requiresDual,
    independentApprovers,
    selfApproved,
    gates,
    score,
    readyForRelease,
    complianceStatus: readyForRelease ? "AUDIT_READY" : "GATED_INCOMPLETE",
  };
}

function buildPayload(evalRes) {
  return {
    issueKey: evalRes.issueKey,
    summary: evalRes.summary,
    priority: evalRes.priority,
    policyProfileId: evalRes.profile.id,
    score: evalRes.score,
    readyForRelease: evalRes.readyForRelease,
    reporterId: evalRes.reporter,
    independentApprovers: [...evalRes.independentApprovers].sort(),
    gateStates: evalRes.gates.map((g) => ({ id: g.id, passed: g.passed })),
  };
}

async function computeSealCheck(evalRes) {
  const stored = sealsByIssue.get(evalRes.issueKey);
  if (!stored) {
    return { hasSeal: false, verified: false, status: "UNSEALED", reason: `No snapshot sealed yet for ${evalRes.issueKey}.` };
  }
  const currentPayload = buildPayload(evalRes);
  const currentHash = await sha256Hex(stableStringify(currentPayload));
  const verified = currentHash === stored.sha256;
  const changedFields = [];
  if (!verified) {
    for (const k of Object.keys(currentPayload)) {
      if (stableStringify(currentPayload[k]) !== stableStringify(stored.payload[k])) {
        changedFields.push(k);
      }
    }
  }
  return {
    hasSeal: true,
    verified,
    status: verified ? "SEAL_INTACT" : "EVIDENCE_DRIFT_DETECTED",
    sealId: stored.sealId,
    sealedHash: stored.sha256,
    currentHash,
    changedFields,
    reason: verified
      ? `SHA-256 evidence seal verified intact (${stored.sealId}).`
      : `Post-seal modification detected on: ${changedFields.join(", ")}. Re-audit required.`,
  };
}

function renderDossier(evalRes, sealCheck) {
  return [
    `# ChangeGate Audit Compliance Certificate: ${evalRes.issueKey}`,
    `* Summary: ${evalRes.summary}`,
    `* Policy Standard: ${evalRes.profile.name} (${evalRes.profile.citation})`,
    `* Release Status: ${evalRes.complianceStatus} (${evalRes.score}/100)`,
    `* Reporter: ${evalRes.reporter}`,
    `* Independent Approvers: ${evalRes.independentApprovers.join(", ") || "none"}`,
    "",
    ...evalRes.gates.map((g) => `* [${g.passed ? "PASS" : "MISSING"}] ${g.label}`),
    "",
    `Seal Status: ${sealCheck.status}${sealCheck.sealId ? ` (${sealCheck.sealId} | sha256 ${sealCheck.sealedHash.slice(0, 20)}...)` : ""}`,
  ].join("\n");
}

async function render() {
  const evalRes = evaluateState(readFormState());
  const sealCheck = await computeSealCheck(evalRes);

  const badge = document.getElementById("score-badge");
  badge.textContent = `${evalRes.score}/100 ${evalRes.complianceStatus}`;
  badge.className = `pill ${evalRes.readyForRelease ? "pill-pass" : "pill-fail"}`;

  document.getElementById("policy-citation").textContent = `${evalRes.profile.name} (${evalRes.profile.citation})`;

  document.getElementById("gates-list").innerHTML = evalRes.gates.map((g) => `
    <div class="gate-row">
      <span>${g.label} (${g.weight} pts)</span>
      <span class="pill ${g.passed ? "pill-pass" : "pill-fail"}">${g.passed ? "PASS" : "MISSING"}</span>
    </div>
  `).join("");

  const sealEl = document.getElementById("seal-status");
  sealEl.textContent = sealCheck.reason;

  const banner = document.getElementById("drift-banner");
  if (sealCheck.hasSeal && !sealCheck.verified) {
    banner.style.display = "block";
    banner.className = "alert-banner alert-fail";
    banner.textContent = `TRIGGER ALERT (${evalRes.issueKey}): ${sealCheck.status} | Changed fields: ${sealCheck.changedFields.join(", ")}`;
  } else if (sealCheck.hasSeal && sealCheck.verified) {
    banner.style.display = "block";
    banner.className = "alert-banner alert-pass";
    banner.textContent = `EVIDENCE SEAL VERIFIED (${evalRes.issueKey}): ${sealCheck.sealId} intact with zero post-approval drift.`;
  } else {
    banner.style.display = "none";
  }

  document.getElementById("dossier-box").textContent = renderDossier(evalRes, sealCheck);
  const confEl = document.getElementById("confluence-badge");
  if (confEl) {
    const blockedByDrift = sealCheck.hasSeal && !sealCheck.verified;
    confEl.className = `alert-banner ${evalRes.readyForRelease && !blockedByDrift ? "alert-pass" : "alert-fail"}`;
    confEl.textContent = `Confluence Macro (${evalRes.issueKey}): ${evalRes.complianceStatus} | Score ${evalRes.score}/100 | Seal: ${sealCheck.status}`;
  }
  return { evalRes, sealCheck };
}

document.getElementById("btn-transition-test").addEventListener("click", async () => {
  const { evalRes, sealCheck } = await render();
  const box = document.getElementById("transition-result");
  box.style.display = "block";
  if (sealCheck.hasSeal && !sealCheck.verified) {
    box.className = "alert-banner alert-fail";
    box.textContent = `WORKFLOW VALIDATOR BLOCKED (${evalRes.issueKey}): EVIDENCE_DRIFT_DETECTED on [${sealCheck.changedFields.join(", ")}]. Re-audit required before release transition.`;
    return;
  }
  if (!evalRes.readyForRelease) {
    const missing = evalRes.gates.filter((g) => !g.passed).map((g) => g.id).join(", ");
    box.className = "alert-banner alert-fail";
    box.textContent = `WORKFLOW VALIDATOR BLOCKED (${evalRes.issueKey}, score ${evalRes.score}/100): missing gates [${missing}].`;
    return;
  }
  box.className = "alert-banner alert-pass";
  box.textContent = `WORKFLOW VALIDATOR ALLOWED (${evalRes.issueKey}): All ${evalRes.gates.length} compliance gates passed and evidence seal intact.`;
});

document.getElementById("preset-pass").addEventListener("click", () => {
  document.getElementById("issue-key").value = "ECO-104";
  document.getElementById("issue-summary").value = "Upgrade aerospace telemetry firmware packet validator";
  document.getElementById("issue-priority").value = "High";
  document.getElementById("issue-reporter").value = "acct-eng-lead";
  document.getElementById("issue-approvers").value = "acct-qa-reviewer, acct-security-officer";
  document.getElementById("issue-desc").value = "Root cause: buffer boundary check failed under burst load. Risk and rollback plan: instant blue/green toggle. Linked SOP-402 on Confluence. Verification passed QA lot report 19.";
  render();
});

document.getElementById("preset-sod").addEventListener("click", () => {
  document.getElementById("issue-key").value = "CAPA-22";
  document.getElementById("issue-summary").value = "Self-approved firmware hotfix bypass attempt";
  document.getElementById("issue-priority").value = "Medium";
  document.getElementById("issue-reporter").value = "acct-eng-lead";
  document.getElementById("issue-approvers").value = "acct-eng-lead";
  document.getElementById("issue-desc").value = "Root cause identified. Risk and rollback plan ready. Linked SOP-11. QA verification attached.";
  render();
});

document.getElementById("preset-gap").addEventListener("click", () => {
  document.getElementById("issue-key").value = "ECO-209";
  document.getElementById("issue-summary").value = "Unverified PCB supplier revision change";
  document.getElementById("issue-priority").value = "Critical";
  document.getElementById("issue-reporter").value = "acct-eng-lead";
  document.getElementById("issue-approvers").value = "acct-qa-reviewer";
  document.getElementById("issue-desc").value = "Updated bill of materials quickly without linking policy or verification test lot.";
  render();
});

for (const id of ["policy-select", "issue-key", "issue-summary", "issue-priority", "issue-reporter", "issue-approvers", "issue-desc"]) {
  document.getElementById(id).addEventListener("input", render);
  document.getElementById(id).addEventListener("change", render);
}

document.getElementById("btn-seal").addEventListener("click", async () => {
  const evalRes = evaluateState(readFormState());
  const payload = buildPayload(evalRes);
  const sha256 = await sha256Hex(stableStringify(payload));
  sealsByIssue.set(evalRes.issueKey, {
    sealId: `seal_${sha256.slice(0, 12)}`,
    sha256,
    payload,
  });
  await render();
});

document.getElementById("btn-verify").addEventListener("click", render);

document.getElementById("btn-tamper").addEventListener("click", async () => {
  const current = document.getElementById("issue-summary").value;
  if (!current.includes("[UNREVIEWED SCOPE EDIT]")) {
    document.getElementById("issue-summary").value = `${current} [UNREVIEWED SCOPE EDIT]`;
  }
  await render();
});

for (const btn of document.querySelectorAll(".mcp-btn")) {
  btn.addEventListener("click", async () => {
    const tool = btn.dataset.tool;
    if (tool === "seal-evidence-snapshot") {
      document.getElementById("btn-seal").click();
      setTimeout(async () => {
        const { evalRes, sealCheck } = await render();
        document.getElementById("mcp-output").textContent = JSON.stringify({ tool, issueKey: evalRes.issueKey, sealCheck }, null, 2);
      }, 60);
      return;
    }
    const { evalRes, sealCheck } = await render();
    let result = evalRes;
    if (tool === "check-segregation-of-duties") {
      result = { issueKey: evalRes.issueKey, reporter: evalRes.reporter, independentApprovers: evalRes.independentApprovers, selfApproved: evalRes.selfApproved };
    } else if (tool === "verify-evidence-seal") {
      result = sealCheck;
    } else if (tool === "export-audit-dossier") {
      result = { issueKey: evalRes.issueKey, markdown: renderDossier(evalRes, sealCheck) };
    }
    document.getElementById("mcp-output").textContent = JSON.stringify({ mcpServer: "changegate-mcp", tool, result }, null, 2);
  });
}

render();
