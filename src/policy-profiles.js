/**
 * Industry Compliance Policy Profiles
 * Configures required audit gates and dual-review thresholds per Jira project.
 */

const POLICY_PROFILES = {
  ISO_9001: {
    id: "ISO_9001",
    name: "ISO 9001 Quality Management",
    citation: "ISO 9001:2015 Clause 8.5.6 Control of Changes",
    requireDualReviewOnMedium: false,
    requireSopLink: true,
    requireVerificationEvidence: true,
  },
  AS9100_AEROSPACE: {
    id: "AS9100_AEROSPACE",
    name: "AS9100D Aerospace & Defense",
    citation: "AS9100D Clause 8.5.6 & Configuration Management",
    requireDualReviewOnMedium: true,
    requireSopLink: true,
    requireVerificationEvidence: true,
  },
  IATF_16949_AUTO: {
    id: "IATF_16949_AUTO",
    name: "IATF 16949 Automotive ECO",
    citation: "IATF 16949 Clause 8.5.6.1 Control of Changes",
    requireDualReviewOnMedium: true,
    requireSopLink: true,
    requireVerificationEvidence: true,
  },
  SOC2_TYPE_II: {
    id: "SOC2_TYPE_II",
    name: "SOC 2 Type II Change Control",
    citation: "AICPA Trust Services Criteria CC8.1",
    requireDualReviewOnMedium: false,
    requireSopLink: true,
    requireVerificationEvidence: true,
  },
};

function resolveProfile(profileId) {
  const key = String(profileId || "ISO_9001").toUpperCase();
  return POLICY_PROFILES[key] || POLICY_PROFILES.ISO_9001;
}

function listPolicyProfiles() {
  return Object.values(POLICY_PROFILES);
}

function policyStorageKey(projectKey) {
  return `changegate:policy:${String(projectKey || "DEFAULT").toUpperCase()}`;
}

async function getProjectPolicy(projectKey, store) {
  if (!store || typeof store.get !== "function") {
    return POLICY_PROFILES.ISO_9001;
  }
  const saved = await store.get(policyStorageKey(projectKey));
  if (saved && saved.profileId) {
    return resolveProfile(saved.profileId);
  }
  return POLICY_PROFILES.ISO_9001;
}

async function setProjectPolicy(projectKey, profileId, store) {
  const normalized = String(profileId || "").toUpperCase();
  if (!POLICY_PROFILES[normalized]) {
    throw new Error(`Unsupported policy profile: ${profileId}`);
  }
  const record = {
    projectKey: String(projectKey || "DEFAULT").toUpperCase(),
    profileId: normalized,
    updatedAt: new Date().toISOString(),
  };
  if (store && typeof store.set === "function") {
    await store.set(policyStorageKey(projectKey), record);
  }
  return {
    ...POLICY_PROFILES[normalized],
    projectKey: record.projectKey,
    updatedAt: record.updatedAt,
  };
}

module.exports = {
  POLICY_PROFILES,
  resolveProfile,
  listPolicyProfiles,
  getProjectPolicy,
  setProjectPolicy,
};
