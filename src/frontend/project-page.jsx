import React, { useEffect, useState } from "react";
import ForgeReconciler, {
  Badge,
  Button,
  Heading,
  Inline,
  SectionMessage,
  Stack,
  Strong,
  Text,
} from "@forge/react";
import { invoke } from "@forge/bridge";

const ProjectPageApp = () => {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke("getProjectAuditOverview");
      setOverview(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const switchPolicy = async (profileId) => {
    setLoading(true);
    try {
      await invoke("setProjectPolicyProfile", { profileId });
      await refresh();
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  if (error) {
    return (
      <SectionMessage appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (!overview) {
    return <Text>Scanning project ECO/CAPA audit readiness...</Text>;
  }

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Heading size="medium">ChangeGate Compliance Overview ({overview.projectKey})</Heading>
        <Button appearance="primary" isDisabled={loading} onClick={refresh}>
          Re-scan Project
        </Button>
      </Inline>

      <Text>
        <Strong>Active Industry Profile:</Strong>{" "}
        {overview.activePolicy ? `${overview.activePolicy.name} (${overview.activePolicy.citation})` : "ISO 9001"}
      </Text>

      <Inline space="space.100">
        {(overview.availablePolicies || []).map((prof) => (
          <Button
            key={prof.id}
            appearance={overview.activePolicy && overview.activePolicy.id === prof.id ? "primary" : "default"}
            isDisabled={loading}
            onClick={() => switchPolicy(prof.id)}
          >
            {prof.name}
          </Button>
        ))}
      </Inline>

      <Inline space="space.200">
        <Text><Strong>Scanned Issues:</Strong> {overview.totalIssues}</Text>
        <Text><Strong>Average Readiness:</Strong> {overview.averageScore}/100</Text>
        <Badge appearance="added">Ready: {overview.readyCount}</Badge>
        <Badge appearance="removed">Blocked: {overview.blockedCount}</Badge>
        <Badge appearance={overview.sodViolations > 0 ? "removed" : "added"}>
          SoD Violations: {overview.sodViolations}
        </Badge>
      </Inline>

      {(overview.driftAlerts || []).length > 0 && (
        <SectionMessage appearance="warning">
          <Text>
            Active post-seal drift alerts detected on {overview.driftAlerts.map((a) => a.issueKey).join(", ")}.
          </Text>
        </SectionMessage>
      )}

      <Heading size="small">Top Systemic Audit Gaps</Heading>
      {overview.topGaps.length === 0 ? (
        <Text>Zero compliance gaps detected across scanned issues.</Text>
      ) : (
        <Stack space="space.075">
          {overview.topGaps.map((g) => (
            <Text key={g.gateId}>
              {g.gateId}: {g.count} issue(s) missing evidence
            </Text>
          ))}
        </Stack>
      )}

      <Heading size="small">Blocked Changes Ranked by Risk</Heading>
      {overview.rankedBlockedIssues.length === 0 ? (
        <Text>All scanned changes meet release gate requirements.</Text>
      ) : (
        <Stack space="space.100">
          {overview.rankedBlockedIssues.map((item) => (
            <Inline key={item.issueKey} spread="space-between" alignBlock="center">
              <Text>
                <Strong>{item.issueKey}</Strong> ({item.priority}): {item.summary}
              </Text>
              <Badge appearance="removed">
                Score {item.score}/100 ({item.missingCount} gaps)
              </Badge>
            </Inline>
          ))}
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ProjectPageApp />
  </React.StrictMode>,
);
