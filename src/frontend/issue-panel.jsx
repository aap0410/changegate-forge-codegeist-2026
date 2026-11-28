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

const IssuePanelApp = () => {
  const [data, setData] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadCompliance = async () => {
    setBusy(true);
    try {
      const res = await invoke("getIssueCompliance");
      setData(res);
    } catch (err) {
      setMessage({ appearance: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    loadCompliance();
  }, []);

  const handleSeal = async () => {
    setBusy(true);
    try {
      const res = await invoke("sealIssueEvidence");
      setMessage({
        appearance: "success",
        text: `Sealed SHA-256 snapshot (${res.seal.sealId}): ${res.seal.sha256.slice(0, 24)}...`,
      });
      await loadCompliance();
    } catch (err) {
      setMessage({ appearance: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    setBusy(true);
    try {
      const res = await invoke("verifyIssueSeal");
      setMessage({
        appearance: res.verified ? "success" : "warning",
        text: res.reason,
      });
      await loadCompliance();
    } catch (err) {
      setMessage({ appearance: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return <Text>Evaluating ChangeGate compliance gates...</Text>;
  }

  return (
    <Stack space="space.150">
      <Inline spread="space-between" alignBlock="center">
        <Heading size="small">Readiness Score: {data.score}/100</Heading>
        <Badge appearance={data.readyForRelease ? "added" : "removed"}>
          {data.complianceStatus}
        </Badge>
      </Inline>

      {message && (
        <SectionMessage appearance={message.appearance}>
          <Text>{message.text}</Text>
        </SectionMessage>
      )}

      <Stack space="space.075">
        {data.gates.map((gate) => (
          <Inline key={gate.id} spread="space-between" alignBlock="center">
            <Text>{gate.label}</Text>
            <Badge appearance={gate.passed ? "added" : "removed"}>
              {gate.passed ? "PASS" : "MISSING"}
            </Badge>
          </Inline>
        ))}
      </Stack>

      <Text>
        <Strong>Evidence Seal:</Strong>{" "}
        {data.sealStatus ? `${data.sealStatus.status} (${data.sealStatus.sealId || "none"})` : "UNSEALED"}
      </Text>

      <Inline space="space.100">
        <Button appearance="primary" isDisabled={busy} onClick={handleSeal}>
          Seal Audit Evidence
        </Button>
        <Button appearance="default" isDisabled={busy} onClick={handleVerify}>
          Verify Integrity
        </Button>
        <Button appearance="subtle" isDisabled={busy} onClick={loadCompliance}>
          Refresh
        </Button>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssuePanelApp />
  </React.StrictMode>,
);
