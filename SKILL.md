---
name: changegate-mcp-compliance
description: Companion Agent Skill for ChangeGate Compliance Vault (Atlassian Rovo MCP Server `changegate-mcp`). Use when an external or Rovo AI agent evaluates Jira Engineering Change Orders (ECO), CAPA records, or SOC 2 production releases before deployment.
---

# ChangeGate Compliance Vault MCP Skill

This skill guides external AI coding agents and Rovo agents invoking the `changegate-mcp` Forge MCP server (`manifest.yml` -> `modules.rovo:mcp`).

## Exposed MCP Tools (`rovo:mcp` -> `changegate-mcp`)

1. `evaluate-issue-gate` (`issueKey`: string, required)
   Returns a `0..100` readiness score, boolean pass/fail states across 6 deterministic gates (Root Cause, Risk/Rollback, SOP Link, Test Evidence, Segregation of Duties, Critical Dual Review), exact remediation instructions, and current SHA-256 seal status.
2. `check-segregation-of-duties` (`issueKey`: string, required)
   Audits reporter, assignee, and approvers to verify no self-approval occurred and enforces 2 independent reviewers on Critical/High priority changes.
3. `list-project-audit-gaps` (`projectKey`: string, required; `maxResults`: integer, optional)
   Scans open project issues and ranks blocked issues plus most frequent systemic audit gaps.
4. `seal-evidence-snapshot` (`issueKey`: string, required)
   Computes canonical sorted-JSON SHA-256 hash of issue evidence and stores an immutable seal record in Atlassian Forge Storage.
5. `verify-evidence-seal` (`issueKey`: string, required)
   Recomputes the current canonical hash and reports `SEAL_INTACT` or `EVIDENCE_DRIFT_DETECTED` along with exact changed field names.

## Recommended Agent Workflow

1. Run `evaluate-issue-gate` on the target Jira issue key before proposing any release transition.
2. If `readyForRelease` is `false`, list each missing gate and its exact remediation step to the engineer without altering issue history.
3. Once `readyForRelease` becomes `true`, call `seal-evidence-snapshot` and record the returned `sealId` and `sha256` digest in the release summary.
4. Before final production cutover, invoke `verify-evidence-seal` to confirm zero unreviewed post-approval changes occurred.
