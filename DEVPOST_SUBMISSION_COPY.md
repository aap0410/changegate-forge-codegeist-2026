# Devpost Submission Copy: Codegeist 2026

## Live Links
* **Live Interactive Sandbox & Product Site**: https://aap0410.github.io/changegate-forge-codegeist-2026/demo.html
* **Product Landing Page**: https://aap0410.github.io/changegate-forge-codegeist-2026/
* **GitHub Repository**: https://github.com/aap0410/changegate-forge-codegeist-2026
* **Privacy & Zero-Egress Policy**: https://aap0410.github.io/changegate-forge-codegeist-2026/privacy.html
* **Support & Documentation**: https://aap0410.github.io/changegate-forge-codegeist-2026/support.html

## Project Name
ChangeGate Compliance Vault: Zero-Egress ECO/CAPA Audit Firewall & MCP Evidence Sealer

## Track & Bonus Categories
* **Main Category**: Specialized Industries
* **Bonus Categories**: Best App with Atlassian MCP (`rovo:mcp`), Best Agents (`rovo:agent`), Best Marketplace Published App

## Elevator Pitch
ChangeGate blocks incomplete ECOs and self-approved production changes inside Jira, enforces ISO 9001 / AS9100 / IATF 16949 / SOC 2 policy gates via Rovo Agent and Atlassian MCP, and detects post-approval tampering in real time inside Forge Storage.

## What It Does
1. **6 Deterministic Audit Gates + 4 Industry Profiles**: Inspects Root Cause Analysis, Risk/Rollback Assessment, linked Confluence SOPs, test/QA attachments, Segregation of Duties (`reporter !== approver`), and multi-reviewer requirements tuned per industry standard (`ISO_9001`, `AS9100_AEROSPACE`, `IATF_16949_AUTO`, `SOC2_TYPE_II`).
2. **Real-Time Drift Watchdog (`trigger: avi:jira:updated:issue`)**: Automatically recomputes SHA-256 canonical digests on issue updates and records `EVIDENCE_DRIFT_DETECTED` alerts if summary, status, approvers, or attachments change after sealing.
3. **Jira Workflow Transition Validator & Confluence SOP Macro**: Hard-blocks Jira transitions to Released whenever gates fail or sealed digests drift, and embeds live audit certificates directly inside Confluence SOP pages.
4. **One-Click Audit Dossier Export**: Generates formatted Markdown compliance certificates containing gate status, independent reviewer IDs, and SHA-256 hashes.
5. **Rovo Agent & Atlassian MCP Server (`rovo:mcp` + `SKILL.md`)**: Exposes `7` typed tools directly to Rovo Chat and external AI agents via `changegate-mcp`.

## How We Built It
Built natively on Atlassian Forge Node.js 22 (`@forge/react` UI Kit native panels, Confluence `macro`, `jira:workflowValidator`, `@forge/resolver`, `@forge/api`, Jira issue triggers, `rovo:agent`, `rovo:mcp`) with zero third-party network egress (`permissions.scopes` strictly scoped to Jira, Confluence summaries, and Forge Storage), accompanied by a live WebCrypto interactive sandbox on GitHub Pages.

## Built With
* Atlassian Forge
* Rovo Agent
* Atlassian MCP (`rovo:mcp`)
* Node.js 22
* React (`@forge/react`)
* Jira Cloud REST API v3

## Demo Video Storyboard (Required < 5 Minutes on YouTube)
1. **0:00 to 0:45 (The Pain)**: Show a High-severity Jira ECO issue missing root cause and self-approved by its reporter inside Jira or the interactive sandbox.
2. **0:45 to 1:50 (Industry Profile & Rovo Agent Remediation)**: Switch project profile to `AS9100D Aerospace`, query `ChangeGate Compliance Auditor` in Rovo, add independent reviewers, attach verification evidence, link Confluence SOP, and watch readiness hit `100/100 AUDIT_READY`.
3. **1:50 to 3:00 (Real-Time SHA-256 Evidence Seal & Drift Watchdog)**: Click `Seal Audit Evidence`, edit the summary post-approval to simulate scope drift, and trigger `EVIDENCE_DRIFT_DETECTED` naming the exact altered field (`summary`).
4. **3:00 to 4:10 (Audit Dossier & MCP Companion Skill)**: Export the formatted Audit Compliance Certificate and test `changegate-mcp` JSON responses alongside `SKILL.md`.
