# Devpost Submission Copy: Codegeist 2026

## Project Name
ChangeGate Compliance Vault: Zero-Egress ECO/CAPA Audit Firewall & MCP Evidence Sealer

## Track & Bonus Categories
* **Main Category**: Specialized Industries
* **Bonus Categories**: Best App with Atlassian MCP (`rovo:mcp`), Best Agents (`rovo:agent`), Best Marketplace Published App

## Elevator Pitch
ChangeGate blocks incomplete ECOs and self-approved production changes inside Jira, exposes real-time compliance audits via Rovo Agent and Atlassian MCP, and seals tamper-evident SHA-256 audit snapshots completely inside Forge Storage.

## What It Does
1. **6 Deterministic Audit Gates on Every Jira Issue**: Inspects Root Cause Analysis, Risk/Rollback Assessment, linked Confluence SOPs, test/QA attachments, Segregation of Duties (`reporter !== approver`), and mandatory dual-reviewer sign-off on High/Critical severity changes.
2. **Project Compliance Radar**: Scans open Jira project issues to surface Segregation of Duties violations and rank highest-risk blocked changes.
3. **Cryptographic SHA-256 Evidence Vault**: Computes canonical sorted-JSON SHA-256 digests saved in native Forge Storage (`storage:app`), detecting post-approval scope drift cleanly.
4. **Rovo Agent & Atlassian MCP Server (`rovo:mcp` + `SKILL.md`)**: Makes every gate check and cryptographic seal callable directly by Jira teams inside Rovo Chat and by external AI coding agents via `changegate-mcp`.

## How We Built It
Implemented natively on Atlassian Forge Node.js 22 (`@forge/react` UI Kit native panels, `@forge/resolver`, `@forge/api`) with zero third-party network egress (`permissions.scopes` strictly scoped to Jira, Confluence summaries, and Forge Storage), verified via Node test suites and `forge lint`.

## Built With
* Atlassian Forge
* Rovo Agent
* Atlassian MCP (`rovo:mcp`)
* Node.js 22
* React (`@forge/react`)
* Jira Cloud REST API v3

## Demo Video Storyboard (Required < 5 Minutes on YouTube)
1. **0:00 to 0:45 (The Pain)**: Show a High-severity Jira ECO issue missing root cause and self-approved by its reporter. Open the `ChangeGate Audit & Evidence Seal` panel showing blocked status and exact missing gates.
2. **0:45 to 2:00 (Rovo Agent & Compliance Remediation)**: Ask `ChangeGate Compliance Auditor` in Rovo to check Segregation of Duties; add independent reviewer approval, attach verification evidence, link Confluence SOP, and refresh to watch score climb to `100/100 AUDIT_READY`.
3. **2:00 to 3:15 (SHA-256 Evidence Seal & Drift Detection)**: Click `Seal Audit Evidence` inside the issue panel, copy the SHA-256 digest, edit the issue summary to simulate unreviewed post-approval scope creep, and click `Verify Integrity` to trigger `EVIDENCE_DRIFT_DETECTED`.
4. **3:15 to 4:20 (Project Radar & MCP Companion Skill)**: Open `ChangeGate Compliance Center` project view and demonstrate `changegate-mcp` + `SKILL.md` tool definitions ready for external AI agents.
