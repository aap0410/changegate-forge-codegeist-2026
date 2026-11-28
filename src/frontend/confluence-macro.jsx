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
  Textfield,
} from "@forge/react";
import { invoke } from "@forge/bridge";

const ConfluenceMacroApp = () => {
  const [issueKey, setIssueKey] = useState("ECO-104");
  const [cert, setCert] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadCert = async (targetKey = issueKey) => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke("getConfluenceMacroCertificate", { issueKey: targetKey });
      setCert(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCert("ECO-104");
  }, []);

  return (
    <Stack space="space.150">
      <Inline spread="space-between" alignBlock="center">
        <Heading size="small">ChangeGate Live Audit Certificate</Heading>
        {cert && (
          <Badge appearance={cert.readyForRelease ? "added" : "removed"}>
            {cert.complianceStatus} ({cert.score}/100)
          </Badge>
        )}
      </Inline>

      <Inline space="space.100" alignBlock="end">
        <Textfield
          name="issueKey"
          label="Linked Jira Change Key"
          value={issueKey}
          onChange={(e) => setIssueKey(e.target.value)}
        />
        <Button appearance="primary" isDisabled={loading} onClick={() => loadCert(issueKey)}>
          Verify Issue
        </Button>
      </Inline>

      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {cert && (
        <Stack space="space.075">
          <Text>
            <Strong>Issue:</Strong> {cert.issueKey} ({cert.summary})
          </Text>
          <Text>
            <Strong>Policy Standard:</Strong> {cert.policyProfile ? cert.policyProfile.name : "ISO 9001"}
          </Text>
          <Text>
            <Strong>Evidence Seal:</Strong>{" "}
            {cert.sealStatus && cert.sealStatus.hasSeal
              ? `${cert.sealStatus.status} (${cert.sealStatus.sealId})`
              : "UNSEALED"}
          </Text>
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ConfluenceMacroApp />
  </React.StrictMode>,
);
