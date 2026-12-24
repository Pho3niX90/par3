import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { describe, expect, it } from "vite-plus/test";

import {
  getOnboardingProviderState,
  resolveOnboardingProviderLoginCommand,
} from "./providerReadiness.logic";
import { onboardingProviderOffersOptionalSignIn } from "./providerReadiness.logic";
import { resolveOnboardingProviderInstallCommand } from "./providerReadiness.logic";

const readyCodex: ServerProvider = {
  instanceId: ProviderInstanceId.make("codex"),
  driver: ProviderDriverKind.make("codex"),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "unknown" },
  checkedAt: "2026-08-23T00:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
};

describe("getOnboardingProviderState", () => {
  it("treats authenticated providers as ready only when their provider status is ready", () => {
    expect(getOnboardingProviderState({ ...readyCodex, auth: { status: "authenticated" } })).toBe(
      "ready",
    );
    expect(
      getOnboardingProviderState({
        ...readyCodex,
        auth: { status: "authenticated" },
        status: "error",
      }),
    ).toBe("attention");
    expect(
      getOnboardingProviderState({
        ...readyCodex,
        auth: { status: "authenticated" },
        status: "warning",
      }),
    ).toBe("attention");
  });

  it("offers sign-in only when the server reports an authentication failure", () => {
    expect(
      getOnboardingProviderState({
        ...readyCodex,
        status: "error",
        auth: { status: "unauthenticated" },
      }),
    ).toBe("signIn");
    expect(getOnboardingProviderState({ ...readyCodex, status: "error" })).toBe("attention");
    expect(getOnboardingProviderState({ ...readyCodex, status: "warning" })).toBe("attention");
  });

  it("offers installation only when an enabled provider is missing", () => {
    expect(getOnboardingProviderState({ ...readyCodex, installed: false, status: "error" })).toBe(
      "install",
    );
  });
});

describe("resolveOnboardingProviderLoginCommand", () => {
  it("quotes a Codex path with spaces for PowerShell", () => {
    expect(
      resolveOnboardingProviderLoginCommand(
        readyCodex,
        {
          ...DEFAULT_SERVER_SETTINGS,
          providerInstances: {
            [ProviderInstanceId.make("codex")]: {
              driver: ProviderDriverKind.make("codex"),
              config: {
                binaryPath: "C:\\Program Files\\Codex & Tools\\codex.exe",
              },
            },
          },
        },
        "windows",
      ),
    ).toBe("& 'C:\\Program Files\\Codex & Tools\\codex.exe' login");
  });
});
describe("GitHub Copilot onboarding", () => {
  const copilot: ServerProvider = {
    ...readyCodex,
    instanceId: ProviderInstanceId.make("copilot"),
    driver: ProviderDriverKind.make("copilot"),
  };
  const settingsFor = (config: Record<string, unknown>) => ({
    ...DEFAULT_SERVER_SETTINGS,
    providerInstances: {
      [copilot.instanceId]: { driver: copilot.driver, config },
    },
  });

  it("installs the CLI through npm on every platform", () => {
    for (const platform of ["windows", "darwin", "linux", "unknown"] as const) {
      expect(resolveOnboardingProviderInstallCommand("copilot", platform)).toBe(
        "npm install -g @github/copilot",
      );
    }
  });

  it("logs in to GitHub.com with the default binary", () => {
    expect(resolveOnboardingProviderLoginCommand(copilot, settingsFor({}), "linux")).toBe(
      "copilot login",
    );
  });

  it("logs in to the configured enterprise host with the configured binary", () => {
    expect(
      resolveOnboardingProviderLoginCommand(
        copilot,
        settingsFor({
          binaryPath: "/opt/copilot/bin/copilot",
          enterpriseUrl: " https://company.ghe.com ",
        }),
        "linux",
      ),
    ).toBe("/opt/copilot/bin/copilot login --host https://company.ghe.com");
  });

  it("drops an enterprise host that would need shell quoting", () => {
    expect(
      resolveOnboardingProviderLoginCommand(
        copilot,
        settingsFor({ enterpriseUrl: "company.ghe.com; rm -rf ~" }),
        "linux",
      ),
    ).toBe("copilot login");
  });

  it("offers sign-in beside a working CLI because its login cannot be read", () => {
    expect(onboardingProviderOffersOptionalSignIn(copilot)).toBe(true);
    expect(onboardingProviderOffersOptionalSignIn({ ...copilot, installed: false })).toBe(false);
    expect(
      onboardingProviderOffersOptionalSignIn({ ...copilot, auth: { status: "authenticated" } }),
    ).toBe(false);
    expect(onboardingProviderOffersOptionalSignIn(readyCodex)).toBe(false);
    expect(onboardingProviderOffersOptionalSignIn(undefined)).toBe(false);
  });
});
