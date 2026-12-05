import { RelayEnvironmentLinkLimitExceededError } from "@t3tools/contracts/relay";
import { describe, expect, it } from "@effect/vitest";

import { markedTextEnglish } from "../errors/translatable.ts";
import { relayProtectedErrorText } from "./errorPresentation.ts";

describe("relayProtectedErrorText", () => {
  it("presents the managed tunnel limit with how many tunnels are allowed", () => {
    const error = new RelayEnvironmentLinkLimitExceededError({
      code: "environment_link_limit_exceeded",
      maxTunnels: 3,
      traceId: "trace-limit",
    });

    expect(markedTextEnglish(relayProtectedErrorText(error))).toContain(
      "maximum of 3 managed tunnels",
    );
  });
});
