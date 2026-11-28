#!/usr/bin/env node
/**
 * 1-Command Jira Cloud Demo Seeder for ChangeGate Compliance Vault
 * Usage:
 *   node scripts/seed-jira-demo.mjs --dry-run --project MFG
 *   FORGE_EMAIL=you@example.com FORGE_API_TOKEN=xxx node scripts/seed-jira-demo.mjs --site mysite.atlassian.net --project MFG
 */

import { pathToFileURL } from "node:url";

function adfParagraph(text) {
  return {
    type: "doc",
    version: 1,
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text }],
      },
    ],
  };
}

export function buildDemoIssuePayloads(projectKey = "MFG") {
  const key = String(projectKey || "MFG").toUpperCase();
  return [
    {
      scenario: "audit_ready_aerospace_eco",
      fields: {
        project: { key },
        summary: "[Demo] Aerospace Telemetry Packet Validator Firmware ECO",
        issuetype: { name: "Task" },
        priority: { name: "High" },
        labels: ["eco", "prod-change", "changegate-demo"],
        description: adfParagraph(
          "Root cause: packet parser buffer overflow under burst telemetry rates. Risk and rollback plan: blue/green bootloader toggle restores prior certified image with zero telemetry loss. Linked SOP-402 on Confluence. Verification passed QA bench lot report 19.",
        ),
      },
      initialComments: [
        "Verification passed QA bench lot 19. Approved for release.",
      ],
    },
    {
      scenario: "sod_self_approval_violation",
      fields: {
        project: { key },
        summary: "[Demo] Telemetry Hotfix Self-Approval Blocked (SoD Violation)",
        issuetype: { name: "Task" },
        priority: { name: "Medium" },
        labels: ["capa", "changegate-demo"],
        description: adfParagraph(
          "Root cause identified in calibration table lookup. Risk and rollback plan ready. Linked SOP-11. Verification checksum log attached in comments.",
        ),
      },
      initialComments: [
        "Verification passed self test. Approved by reporter.",
      ],
    },
    {
      scenario: "incomplete_critical_change",
      fields: {
        project: { key },
        summary: "[Demo] Incomplete Critical Sensor Revision (Workflow Gate Block)",
        issuetype: { name: "Task" },
        priority: { name: "Critical" },
        labels: ["critical", "changegate-demo"],
        description: adfParagraph(
          "Draft supplier revision update awaiting root cause analysis, SOP link, and dual independent QA review.",
        ),
      },
      initialComments: [],
    },
  ];
}

function parseArgs(argv) {
  const opts = { dryRun: false, site: "", project: "MFG" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--site" && argv[i + 1]) opts.site = argv[++i];
    else if (a === "--project" && argv[i + 1]) opts.project = argv[++i];
  }
  return opts;
}

async function seedLiveJira({ site, project }) {
  const email = process.env.FORGE_EMAIL;
  const token = process.env.FORGE_API_TOKEN;
  if (!site || !email || !token) {
    throw new Error("Live mode requires --site <domain>.atlassian.net plus FORGE_EMAIL and FORGE_API_TOKEN env vars (or pass --dry-run).");
  }
  const authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
  const baseUrl = site.startsWith("http") ? site.replace(/\/+$/, "") : `https://${site.replace(/\/+$/, "")}`;
  const created = [];

  for (const item of buildDemoIssuePayloads(project)) {
    const res = await fetch(`${baseUrl}/rest/api/3/issue`, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ fields: item.fields }),
    });
    if (!res.ok) {
      throw new Error(`Failed creating demo issue (${item.scenario}): HTTP ${res.status} ${await res.text()}`);
    }
    const body = await res.json();
    for (const text of item.initialComments) {
      await fetch(`${baseUrl}/rest/api/3/issue/${body.key}/comment`, {
        method: "POST",
        headers: {
          Authorization: authHeader,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ body: adfParagraph(text) }),
      });
    }
    created.push({ scenario: item.scenario, key: body.key });
  }
  return created;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.dryRun) {
    const payloads = buildDemoIssuePayloads(opts.project);
    console.log(JSON.stringify({ mode: "dry-run", project: opts.project.toUpperCase(), count: payloads.length, payloads }, null, 2));
    return;
  }
  const created = await seedLiveJira(opts);
  console.log(JSON.stringify({ mode: "live", created }, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
