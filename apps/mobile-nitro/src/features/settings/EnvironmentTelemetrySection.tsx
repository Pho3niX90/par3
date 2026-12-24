import { useAtomValue } from "@effect/atom-react";
import { AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isTelemetryTierBelow, type TelemetryTier } from "@t3tools/contracts/settings";
import {
  TELEMETRY_TIERS,
  TELEMETRY_TIER_DESCRIPTIONS,
  TELEMETRY_TIER_LABELS,
} from "@t3tools/client-runtime/contract-labels";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { msg } from "gt-i18n";
import { useState } from "react";

import { useMessages } from "../../i18n/messages.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { serverEnvironment, useEnvironmentScope } from "../../state/server.ts";
import { GroupedRow, GroupedSection } from "../../ui/Grouped.tsx";
import { Note } from "./controls.tsx";

export function EnvironmentTelemetrySection(props: {
  readonly environmentId: EnvironmentId;
  readonly connected: boolean;
}) {
  const m = useMessages();
  const config = useAtomValue(serverEnvironment.configValueAtom(props.environmentId));
  const canWrite = useEnvironmentScope(props.environmentId, AuthSettingsWriteScope);
  const [selected, setSelected] = useState<{ tier: TelemetryTier; raise: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const status = config?.observability.telemetry;
  if (config?.environment.capabilities.telemetryTiers !== true || status === undefined) return null;

  const disabled = !props.connected || !canWrite || status.lockedBy !== undefined || saving;
  async function save(input: { tier: TelemetryTier; raise: boolean }) {
    setSaving(true);
    setFailed(false);
    setSelected(null);
    const result = await runAtomCommand(
      appAtomRegistry,
      serverEnvironment.setTelemetryTier,
      {
        environmentId: props.environmentId,
        input,
      },
      { reportFailure: false },
    );
    setFailed(result._tag !== "Success" || result.value.configuredTier !== input.tier);
    setSaving(false);
  }

  return (
    <GroupedSection title={m(msg("Telemetry"))}>
      {TELEMETRY_TIERS.map((tier) => (
        <GroupedRow
          key={tier}
          title={m(TELEMETRY_TIER_LABELS[tier])}
          subtitle={m(TELEMETRY_TIER_DESCRIPTIONS[tier])}
          icon={status.effectiveTier === tier ? "checkmark" : "circle"}
          disabled={disabled}
          onPress={() =>
            setSelected(
              tier === status.effectiveTier
                ? null
                : { tier, raise: isTelemetryTierBelow(status.configuredTier, tier) },
            )
          }
        />
      ))}
      {selected !== null && !disabled ? (
        <>
          <GroupedRow
            title={m(msg("Apply"))}
            detail={m(TELEMETRY_TIER_LABELS[selected.tier])}
            onPress={() => void save(selected)}
          />
          <GroupedRow title={m(msg("Cancel"))} onPress={() => setSelected(null)} />
        </>
      ) : null}
      {status.lockedBy !== undefined ? <Note>{m(msg("Locked"))}</Note> : null}
      {status.paused ? <Note>{m(msg("Paused"))}</Note> : null}
      {failed ? <Note>{m(msg("The action could not be completed. Try again."))}</Note> : null}
    </GroupedSection>
  );
}
