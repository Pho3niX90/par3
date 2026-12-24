import { useAtomValue } from "@effect/atom-react";
import { useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isTelemetryTierBelow, type TelemetryTier } from "@t3tools/contracts/settings";
import {
  TELEMETRY_TIERS,
  TELEMETRY_TIER_DESCRIPTIONS,
  TELEMETRY_TIER_LABELS,
} from "@t3tools/client-runtime/contract-labels";
import * as Dialog from "../../components/ui/Dialog";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { SettingsSection } from "./components/SettingsSection";

export function EnvironmentTelemetrySection(props: {
  readonly environmentId: EnvironmentId;
  readonly connected: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const config = useAtomValue(serverEnvironment.configValueAtom(props.environmentId));
  const canWrite = useEnvironmentScope(props.environmentId, AuthSettingsWriteScope);
  const changeTier = useAtomCommand(serverEnvironment.setTelemetryTier, { reportFailure: false });
  const [saving, setSaving] = useState(false);
  const status = config?.observability.telemetry;
  if (config?.environment.capabilities.telemetryTiers !== true || status === undefined) return null;

  const disabled = !props.connected || !canWrite || status.lockedBy !== undefined || saving;
  function select(tier: TelemetryTier, raise: boolean) {
    Dialog.alert(m(TELEMETRY_TIER_LABELS[tier]), m(TELEMETRY_TIER_DESCRIPTIONS[tier]), [
      { text: gt`Cancel`, style: "cancel" },
      {
        text: gt`Apply`,
        onPress: async () => {
          setSaving(true);
          const result = await changeTier({
            environmentId: props.environmentId,
            input: { tier, raise },
          });
          setSaving(false);
          if (result._tag !== "Success" || result.value.configuredTier !== tier) {
            Dialog.alert(gt`The action could not be completed. Try again.`);
          }
        },
      },
    ]);
  }

  return (
    <SettingsSection
      title={gt`Telemetry`}
      {...(status.lockedBy === undefined
        ? status.paused
          ? { footer: gt`Paused` }
          : {}
        : { footer: gt`Locked` })}
    >
      {TELEMETRY_TIERS.map((tier, index) => (
        <ListChoiceRow
          key={tier}
          label={m(TELEMETRY_TIER_LABELS[tier])}
          description={m(TELEMETRY_TIER_DESCRIPTIONS[tier])}
          selected={status.effectiveTier === tier}
          separated={index > 0}
          disabled={disabled || status.effectiveTier === tier}
          onPress={() => select(tier, isTelemetryTierBelow(status.configuredTier, tier))}
        />
      ))}
    </SettingsSection>
  );
}
