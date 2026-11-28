# ChangeGate Compliance Vault (Atlassian Forge + Rovo Agent + MCP Server)

* **Live Product & Sandbox Site**: https://aap0410.github.io/changegate-forge-codegeist-2026/
* **Interactive Sandbox**: https://aap0410.github.io/changegate-forge-codegeist-2026/demo.html
* **Privacy Policy**: https://aap0410.github.io/changegate-forge-codegeist-2026/privacy.html
* **Support & Pricing**: https://aap0410.github.io/changegate-forge-codegeist-2026/support.html
* **Source Repository**: https://github.com/aap0410/changegate-forge-codegeist-2026

**ChangeGate** turns Jira Engineering Change Orders (ECOs), CAPA records, and production software change requests into tamper-evident, audit-ready release packets hosted 100% on Atlassian infrastructure (`Runs on Atlassian` zero external egress).

Built for **Codegeist 2026** targeting:
1. **Main Category**: Specialized Industries (Aerospace, Manufacturing, Automotive, and Regulated Engineering)
2. **Bonus**: Best App with Atlassian MCP (`rovo:mcp` + companion [SKILL.md](./SKILL.md))
3. **Bonus**: Best Rovo Agents (`rovo:agent` + `7` deterministic `action` modules)
4. **Bonus**: Best Marketplace Published App ([MARKETPLACE_LISTING_PREP.md](./MARKETPLACE_LISTING_PREP.md))

## Core Architecture (`manifest.yml`)

* **4 Industry Compliance Policy Profiles (`src/policy-profiles.js`)**: Configure project-wide gates for **ISO 9001**, **AS9100D Aerospace**, **IATF 16949 Automotive**, or **SOC 2 Type II** (`set-compliance-profile`).
* **Jira Issue Panel (`changegate-issue-panel`)**: Live UI Kit panel evaluating 6 deterministic compliance gates, active industry citation, SHA-256 seal status, and one-click Markdown Audit Compliance Certificate export (`export-audit-dossier`).
* **Jira Workflow Transition Validator (`changegate-release-validator`)**: Blocks Jira release transitions automatically whenever required compliance gates fail or sealed issue evidence suffers post-approval tampering.
* **Confluence SOP Macro (`changegate-confluence-certificate`)**: Embeds live Jira ECO/CAPA audit readiness and SHA-256 evidence seal verification badges directly inside Confluence pages.
* **Jira Project Dashboard (`changegate-project-dashboard`)**: Project-wide readiness scoreboard ranking blocked issues, systemic documentation gaps, and real-time drift alerts.
* **Real-Time Drift Watchdog Trigger (`changegate-drift-watchdog` / `avi:jira:updated:issue`)**: Automatically verifies sealed Jira issues whenever edited and logs `EVIDENCE_DRIFT_DETECTED` into Forge Storage (`storage:app`) on post-approval tampering.
* **Rovo Agent (`changegate-auditor`) & Rovo MCP Server (`changegate-mcp`)**: Exposes all 7 audit, policy, dossier, and sealing actions natively inside Atlassian Rovo and external MCP clients via [SKILL.md](./SKILL.md).

## Local Verification & Deployment Commands

Run deterministic unit & integration tests (zero Jira credentials needed):

```bash
npm install
npm test
```

Deploy to your free Atlassian Developer cloud site and seed 3 realistic demo issues in 5 seconds:

```bash
npx forge login
npx forge register
npx forge deploy
npx forge install
node scripts/seed-jira-demo.mjs --site your-site.atlassian.net --project MFG
```
