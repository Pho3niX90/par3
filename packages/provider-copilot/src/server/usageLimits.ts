import type { ServerProviderUsageLimits } from "@t3tools/contracts/providerUsageLimits";
import {
  clampPercent,
  makeUnavailableUsageLimits,
  makeUsageLimits,
} from "@t3tools/provider-core/server/usageLimits";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";

import type { CopilotQuota } from "./sdk.ts";

// Copilot also reports editor completions, which the CLI never spends.
const QUOTAS = [
  { id: "premium_interactions", label: "Monthly" },
  { id: "chat", label: "Monthly chat" },
];

/**
 * The quotas an account can run out of, with GitHub's own usage page beside them. A plan with none,
 * such as a company seat, still gets the page, as does one Copilot could not read (`undefined`).
 */
export function copilotUsageLimits(
  quota: CopilotQuota | undefined,
  checkedAt: string,
  account: {
    readonly accountReset?: string | undefined;
    readonly usagePageUrl?: string | undefined;
  } = {},
): ServerProviderUsageLimits | undefined {
  const windows = QUOTAS.flatMap(({ id, label }) => {
    const snapshot = quota?.quotaSnapshots[id];
    // A plan that includes none of these would show as used up.
    if (
      snapshot === undefined ||
      snapshot.isUnlimitedEntitlement ||
      snapshot.entitlementRequests === 0
    ) {
      return [];
    }
    // Older CLIs put the snapshot timestamp in resetDate.
    const reset = [snapshot.resetDate, account.accountReset].find(
      (date) => date !== undefined && Date.parse(date) > Date.parse(checkedAt),
    );
    const end = reset === undefined ? undefined : DateTime.makeUnsafe(reset);
    return [
      {
        id,
        kind: "monthly" as const,
        label,
        usedPercent: clampPercent(100 - snapshot.remainingPercentage),
        ...(end === undefined
          ? {}
          : {
              resetsAt: DateTime.formatIso(end),
              windowDurationMins: Duration.toMinutes(
                DateTime.distance(DateTime.subtract(end, { months: 1 }), end),
              ),
            }),
        ...(snapshot.usageAllowedWithExhaustedQuota || snapshot.overageAllowedWithExhaustedQuota
          ? { overageAllowed: true }
          : {}),
      },
    ];
  });
  const externalUsage =
    account.usagePageUrl === undefined
      ? undefined
      : { label: "GitHub Copilot usage", url: account.usagePageUrl };
  if (windows.length > 0) {
    return {
      ...makeUsageLimits({ checkedAt, windows }),
      ...(externalUsage === undefined ? {} : { externalUsage }),
    };
  }
  return externalUsage === undefined
    ? undefined
    : {
        ...makeUnavailableUsageLimits({
          checkedAt,
          // A failed read keeps the limits already shown.
          ...(quota === undefined
            ? { reason: "probeFailed" }
            : {
                reason: "unsupported",
                message:
                  "GitHub tracks Copilot usage on your account. Open your Copilot settings to see your credits used and your allowance.",
              }),
        }),
        externalUsage,
      };
}
