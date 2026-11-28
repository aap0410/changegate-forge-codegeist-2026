# Atlassian Marketplace Commercialization Plan (`ChangeGate`)

## Marketplace Live Assets Ready
* **App Homepage**: https://aap0410.github.io/changegate-forge-codegeist-2026/
* **Privacy Policy URL**: https://aap0410.github.io/changegate-forge-codegeist-2026/privacy.html
* **Support & Documentation URL**: https://aap0410.github.io/changegate-forge-codegeist-2026/support.html
* **Marketplace Icons**: `docs/assets/changegate-icon-128.png` (`128x128`) and `docs/assets/changegate-icon-512.png` (`512x512`)
* **Screenshots**: `docs/assets/shot_01_landing.png` through `shot_04_audit_dossier_mcp.png`

## Why ChangeGate Converts to Recurring SaaS Revenue
Regulated engineering teams (aerospace, industrial manufacturing, robotics, semiconductors, SOC 2 SaaS) already use Jira and Confluence as their system of record and actively budget for **ECO/CAPA audit readiness** and **Segregation of Duties** tooling to survive ISO 9001, AS9100, IATF 16949, and SOC 2 audits without paying `$30k+` per year for standalone QMS suites.

## Marketplace Trust & Pricing Positioning
* **`Runs on Atlassian` Eligible**: Zero `external:` egress permissions in `manifest.yml`; all computation and cryptographic SHA-256 sealing run exclusively inside Atlassian Forge + Forge Storage (`storage:app`).
* **Suggested Paid Tier**: Free up to `10` active users; `$3.00` per user/month above `10` users (e.g., a 50-engineer team pays `$150/month`; 20 paying teams = `$3,000/month` recurring).

## Final Marketplace Submission Checklist
1. Deploy production environment (`npx forge deploy -e production`).
2. Upload `docs/assets/changegate-icon-512.png` and `docs/assets/shot_*.png` in Atlassian Partner Portal.
3. Paste the live Privacy Policy and Support URLs above.
4. Submit listing for Marketplace review before **Dec 22, 2026** so your Codegeist entry also qualifies for the **`$1,500` Best Marketplace Published App** bonus track.
