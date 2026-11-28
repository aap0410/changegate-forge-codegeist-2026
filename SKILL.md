---
name: changegate-mcp-compliance
description: Companion Agent Skill for ChangeGate Compliance Vault (Atlassian Rovo MCP Server `changegate-mcp`). Use when an external or Rovo AI agent evaluates Jira Engineering Change Orders (ECO), CAPA records, or SOC 2 production releases before deployment.
---

# ChangeGate Compliance Vault MCP Skill

This skill guides external AI coding agents and Rovo agents invoking the `changegate-mcp` Forge MCP server (`manifest.yml` -> `modules.rovo:mcp`).

## Exposed MCP Tools (`rovo:mcp` -> `changegate-mcp`)

1. `evaluate-issue-gate` (`issueKey`: string, required)
   Returns a `0..100` readiness score, boolean pass/fail states across 6 deterministic gates (Root Cause, Risk/Rollback, SOP Link, Test Evidence, Segregation of Duties, Multi-Reviewer Policy Gate), active industry policy citation, exact remediation instructions, and current SHA-256 seal status.
2. `check-segregation-of-duties` (`issueKey`: string, required)
   Audits reporter, assignee, and approvers to verify no self-approval occurred and enforces dual independent reviewers per active industry policy.
3. `list-project-audit-gaps` (`projectKey`: string, required; `maxResults`: integer, optional)
   Scans open project issues and ranks blocked issues, active drift alerts, and most frequent systemic audit gaps.
4. `seal-evidence-snapshot` (`issueKey`: string, required)
   Computes canonical sorted-JSON SHA-256 hash of issue evidence and stores an immutable seal record in Atlassian Forge Storage.
5. `verify-evidence-seal` (`issueKey`: string, required)
   Recomputes the current canonical hash and reports `SEAL_INTACT` or `EVIDENCE_DRIFT_DETECTED` along with exact changed field names.
6. `set-compliance-profile` (`projectKey`: string, required; `profileId`: enum `ISO_9001 | AS9100_AEROSPACE | IATF_16949_AUTO | SOC2_TYPE_II`, required)
   Configures the active compliance policy profile for a Jira project inside Forge Storage.
7. `export-audit-dossier` (`issueKey`: string, required)
   Generates a structured Markdown audit certificate listing gate outcomes, independent approvers, policy citation, and cryptographic seal status.

## Recommended Agent Workflow

1. Run `evaluate-issue-gate` on the target Jira issue key before proposing any release transition.
2. If `readyForRelease` is `false`, list each missing gate and its exact remediation step to the engineer without altering issue history.
3. Once `readyForRelease` becomes `true`, call `seal-evidence-snapshot` and record the returned `sealId` and `sha256` digest in the release summary.
4. Before final production cutover, invoke `verify-evidence-seal` and `export-audit-dossier` to prove zero unreviewed post-approval changes occurred.
