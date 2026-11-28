# Atlassian Marketplace Commercialization Plan (`ChangeGate`)

## Why ChangeGate Converts to Recurring SaaS Revenue
Regulated engineering teams (aerospace, industrial manufacturing, robotics, semiconductors, SOC 2 SaaS) already use Jira and Confluence as their system of record and actively budget for **ECO/CAPA audit readiness** and **Segregation of Duties** tooling to survive ISO 9001, AS9100, and SOC 2 audits without paying `$30k+` per year for standalone QMS suites.

## Marketplace Trust & Pricing Positioning
* **`Runs on Atlassian` Eligible**: Zero `external:` egress permissions in `manifest.yml`; all computation and cryptographic SHA-256 sealing run exclusively inside Atlassian Forge + Forge Storage (`storage:app`). Security reviews pass fast for enterprise Jira Cloud admins.
* **Suggested Paid Tier**: Free up to `10` active users (captures Codegeist evaluation & small startups); `$3.00` per user/month above `10` users (e.g., a 50-engineer plant pays `$150/month`; 20 paying teams = `$3,000/month` recurring with minimal support overhead).

## Pre-Submission Marketplace Checklist
1. Deploy production environment (`npx forge deploy -e production`).
2. Add crisp `128x128` app icon + 3 UI screenshots (`Issue Panel Score`, `Drift Detection Alert`, `Project Radar`).
3. Enable Atlassian Partner Portal Vendor profile + App Privacy Policy + SLA page in GitHub README.
4. Submit app for Marketplace review **before Dec 22, 2026** so your Codegeist entry also qualifies for the **`$1,500` Best Marketplace Published App** bonus track.
