# ChangeGate Compliance Vault (Atlassian Forge + Rovo Agent + MCP Server)

**ChangeGate** turns Jira Engineering Change Orders (ECOs), CAPA records, and production software change requests into tamper-evident, audit-ready release packets hosted 100% on Atlassian infrastructure (`Runs on Atlassian` zero external egress).

Built for **Codegeist 2026** targeting:
1. **Main Category**: Specialized Industries (Aerospace, Manufacturing, Hardware Quality & Regulated Engineering)
2. **Bonus**: Best App with Atlassian MCP (`rovo:mcp` + companion [SKILL.md](./SKILL.md))
3. **Bonus**: Best Rovo Agents (`rovo:agent` + 5 deterministic `action` modules)
4. **Bonus**: Best Marketplace Published App

## Core Architecture (`manifest.yml`)

* **Jira Issue Panel (`changegate-issue-panel`)**: Live UI Kit panel evaluating 6 deterministic compliance gates (Root Cause Analysis, Risk & Rollback Plan, Linked Confluence SOP, Verification Evidence, Segregation of Duties where `reporter !== approver`, and Dual Review for High/Critical changes).
* **Jira Project Dashboard (`changegate-project-dashboard`)**: Project-wide readiness scoreboard ranking blocked issues and systemic documentation gaps.
* **SHA-256 Audit Evidence Vault (`src/evidence-vault.js`)**: Seals canonical issue evidence snapshots inside Forge App Storage (`storage:app`) and flags `EVIDENCE_DRIFT_DETECTED` if any post-approval edits alter summary, approvers, attachments, or status.
* **Rovo Agent (`changegate-auditor`) & Rovo MCP Server (`changegate-mcp`)**: Exposes all 5 audit and evidence-sealing actions natively inside Atlassian Rovo and to external MCP clients via [SKILL.md](./SKILL.md).

## Local Verification & Deployment Commands

Run deterministic unit & integration tests (zero Jira credentials needed):

```bash
npm install
npm test
npx forge lint
```

Deploy to your free Atlassian Developer cloud site:

```bash
npx forge login
npx forge register
npx forge deploy
npx forge install
```
