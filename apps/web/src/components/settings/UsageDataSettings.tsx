import { useGT } from "gt-react";
import { hasRelayTracingConfig } from "../../cloud/publicConfig";
import { isHostedStaticApp } from "../../hostedPairing";
import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import { Switch } from "../ui/switch";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";
import { TelemetrySettings } from "./TelemetrySettings";

export function TelemetrySettingsPanel() {
  const gt = useGT();
  const showDeviceRow = isHostedStaticApp() && hasRelayTracingConfig();
  return (
    <SettingsPageContainer>
      <SettingsSection title={gt`Usage data`} id="usage-data">
        <TelemetrySettings />
      </SettingsSection>
      {showDeviceRow ? (
        <SettingsSection title={gt`This device`} id="usage-data-device-section">
          <DeviceRelayDiagnosticsRow />
        </SettingsSection>
      ) : null}
    </SettingsPageContainer>
  );
}

function DeviceRelayDiagnosticsRow() {
  const gt = useGT();
  const enabled = useClientSettings((settings) => settings.relayDiagnosticsEnabled);

  return (
    <SettingsRow
      id="usage-data-device"
      title={gt`Send connection diagnostics from this device`}
      description={gt`Send connection timing traces from this browser to help diagnose Parity Connect issues.`}
      devicePreference
      control={
        <Switch
          aria-label={gt`Send connection diagnostics from this device`}
          checked={enabled}
          onCheckedChange={(checked) => {
            void updateClientSettings({ relayDiagnosticsEnabled: checked });
          }}
        />
      }
    />
  );
}
