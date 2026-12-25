import {
  makeManualOnlyProviderMaintenanceCapabilities,
  makePackageManagedProviderMaintenanceResolver,
  makeProviderMaintenanceCapabilities,
  runProbe,
  type ProviderMaintenanceCapabilitiesResolver,
  type ProviderMaintenanceResolutionContext,
  type ProviderMaintenanceResolverServices,
} from "@t3tools/provider-core/server/maintenanceResolver";
import * as Effect from "effect/Effect";

import { COPILOT_PROVIDER } from "./sdk.ts";

const NPM_PACKAGE_NAME = "@github/copilot";

const packageManaged = makePackageManagedProviderMaintenanceResolver({
  provider: COPILOT_PROVIDER,
  npmPackageName: NPM_PACKAGE_NAME,
  mise: { tool: "copilot" },
  // `copilot update` only fills the CLI's own download cache, which the SDK makes it ignore.
  nativeUpdate: null,
});

// WinGet names a package's folder `<id>_<source>`; the id keeps a prerelease on its own channel.
const WINGET_PACKAGE = /[\\/]WinGet[\\/]Packages[\\/](GitHub\.Copilot(?:\.\w+)?)_[^\\/]+[\\/]/i;
const WINGET_USER_SCOPE = /[\\/]AppData[\\/]Local[\\/]Microsoft[\\/]WinGet[\\/]/i;

const resolveWinGet = Effect.fn("CopilotMaintenance.resolveWinGet")(function* (
  context: ProviderMaintenanceResolutionContext,
) {
  const id = WINGET_PACKAGE.exec(context.realCommandPath)?.[1];
  if (context.platform !== "win32" || id === undefined) return null;
  const services = yield* Effect.context<ProviderMaintenanceResolverServices>();
  const selection = ["--id", id, "--exact"];
  const unattended = ["--source", "winget", "--accept-source-agreements"];
  const command = ["winget", "upgrade", ...selection].join(" ");
  // WinGet can lag npm, so only it can say what an upgrade installs. Newest comes first.
  const lookupLatestVersion = runProbe(
    "winget",
    ["show", ...selection, "--versions", ...unattended, "--disable-interactivity"],
    context.env,
  ).pipe(
    Effect.map((output) => /^v?(\d+\.\d+\.\d+\S*)\s*$/m.exec(output ?? "")?.[1] ?? null),
    Effect.provideContext(services),
  );
  // An install for all users needs an administrator, which the server is not.
  if (!WINGET_USER_SCOPE.test(context.realCommandPath)) {
    return makeManualOnlyProviderMaintenanceCapabilities({
      provider: COPILOT_PROVIDER,
      packageName: NPM_PACKAGE_NAME,
      installPath: context.realCommandPath,
      manualCommand: command,
      lookupLatestVersion,
    });
  }
  return makeProviderMaintenanceCapabilities({
    provider: COPILOT_PROVIDER,
    packageName: NPM_PACKAGE_NAME,
    updateExecutable: "winget",
    updateArgs: [
      "upgrade",
      ...selection,
      ...unattended,
      "--accept-package-agreements",
      "--silent",
      "--disable-interactivity",
    ],
    updateCommand: command,
    updateLockKey: "winget",
    platform: context.platform,
    env: context.env,
    latestVersion: null,
    lookupLatestVersion,
  });
});

/** GitHub's install script puts a plain binary in one of two folders; running it again updates it. */
function installScriptCommand(context: ProviderMaintenanceResolutionContext): string | null {
  if (context.platform === "win32") return null;
  const script = "curl -fsSL https://gh.io/copilot-install |";
  if (context.realCommandPath === "/usr/local/bin/copilot") return `${script} sudo bash`;
  return context.realCommandPath.endsWith("/.local/bin/copilot")
    ? `${script} PREFIX="$HOME/.local" bash`
    : null;
}

export const CopilotMaintenanceResolver: ProviderMaintenanceCapabilitiesResolver = {
  resolve: Effect.fn("CopilotMaintenance.resolve")(function* (context) {
    const winget = context && (yield* resolveWinGet(context));
    if (winget) return winget;
    const capabilities = yield* packageManaged.resolve(context);
    if (!context || capabilities.update || capabilities.manualCommand) return capabilities;
    const manualCommand = installScriptCommand(context);
    return manualCommand === null ? capabilities : { ...capabilities, manualCommand };
  }),
};
