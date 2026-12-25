import { assert, it } from "@effect/vitest";
import { noCompatibilityPolicy } from "@t3tools/provider-core/server/compatibility";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { CopilotSettings } from "../settings.ts";
import { COPILOT_TEST_LAYER } from "./fakeCopilotSdk.ts";
import { CopilotMaintenanceResolver } from "./maintenance.ts";
import { CopilotSdk, CopilotSdkError } from "./sdk.ts";
import { checkCopilotProvider } from "./status.ts";

const decodeSettings = Schema.decodeEffect(CopilotSettings);

const printing = (output: string, commands: Array<string> = []) =>
  ChildProcessSpawner.make((command) => {
    if (ChildProcess.isStandardCommand(command)) {
      commands.push([command.command, ...command.args].join(" "));
    }
    return Effect.succeed(
      ChildProcessSpawner.makeHandle({
        pid: ChildProcessSpawner.ProcessId(1),
        exitCode: Effect.succeed(ChildProcessSpawner.ExitCode(0)),
        exitStatus: Effect.succeed({ _tag: "Exited", code: ChildProcessSpawner.ExitCode(0) }),
        isRunning: Effect.succeed(false),
        kill: () => Effect.void,
        unref: Effect.succeed(Effect.void),
        stdin: Sink.drain,
        stdout: Stream.make(new TextEncoder().encode(output)),
        stderr: Stream.empty,
        all: Stream.empty,
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
      }),
    );
  });

const resolve = (commandPath: string, platform: NodeJS.Platform) =>
  CopilotMaintenanceResolver.resolve({
    binaryPath: "copilot",
    resolvedCommandPath: commandPath,
    realCommandPath: commandPath,
    env: {},
    platform,
  }).pipe(Effect.provideService(HostProcess.Platform, platform));

const winGetPackage = (root: string, id: string) =>
  `${root}\\WinGet\\Packages\\${id}_Microsoft.Winget.Source_8wekyb3d8bbwe\\copilot.exe`;

it.layer(COPILOT_TEST_LAYER)("Copilot with the user's own model provider", (it) => {
  it.effect("does not start, since its prompts would go to GitHub instead", () => {
    const commands: Array<string> = [];
    return Effect.gen(function* () {
      const { provider } = yield* checkCopilotProvider(
        yield* decodeSettings({ binaryPath: process.execPath }),
        { COPILOT_PROVIDER_BASE_URL: "http://127.0.0.1:11434/v1" },
        process.cwd(),
        noCompatibilityPolicy,
      );
      assert.equal(provider.status, "error");
      assert.include(provider.message, "COPILOT_PROVIDER_BASE_URL");
      assert.deepEqual(commands, []);
    }).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, printing("", commands)));
  });
});

it.layer(COPILOT_TEST_LAYER)("Copilot CLI updates", (it) => {
  it.effect.each(["GitHub.Copilot", "GitHub.Copilot.Prerelease"])(
    "updates a WinGet install of %s through WinGet, to the version WinGet has",
    (id) =>
      Effect.gen(function* () {
        const capabilities = yield* resolve(
          winGetPackage("C:\\Users\\me\\AppData\\Local\\Microsoft", id),
          "win32",
        );
        assert.equal(capabilities.update?.executable, "winget");
        assert.deepEqual(capabilities.update?.args.slice(0, 4), ["upgrade", "--id", id, "--exact"]);
        assert.equal(capabilities.update?.command, `winget upgrade --id ${id} --exact`);
        assert.equal(yield* capabilities.lookupLatestVersion!, "1.0.129");
      }).pipe(
        Effect.provideService(
          ChildProcessSpawner.ChildProcessSpawner,
          printing("Found Copilot CLI\r\nVersion\r\n--------\r\n1.0.129\r\n1.0.128\r\n"),
        ),
      ),
  );

  it.effect.each([
    {
      path: winGetPackage("C:\\Program Files", "GitHub.Copilot"),
      platform: "win32" as const,
      command: "winget upgrade --id GitHub.Copilot --exact",
    },
    {
      path: "/home/me/.local/bin/copilot",
      platform: "linux" as const,
      command: 'curl -fsSL https://gh.io/copilot-install | PREFIX="$HOME/.local" bash',
    },
    {
      path: "/usr/local/bin/copilot",
      platform: "linux" as const,
      command: "curl -fsSL https://gh.io/copilot-install | sudo bash",
    },
    { path: "/opt/tools/copilot", platform: "linux" as const, command: undefined },
  ])("never runs an update itself for $path", ({ path, platform, command }) =>
    Effect.gen(function* () {
      const capabilities = yield* resolve(path, platform);
      assert.isNull(capabilities.update);
      assert.equal(capabilities.manualCommand, command);
      assert.equal(capabilities.installPath, path);
    }).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, printing(""))),
  );

  it.effect("reports the installed version of a CLI too old to start, so it can be updated", () => {
    const commands: Array<string> = [];
    return Effect.gen(function* () {
      const { provider } = yield* checkCopilotProvider(
        yield* decodeSettings({ binaryPath: process.execPath }),
        {},
        process.cwd(),
        noCompatibilityPolicy,
      );
      assert.equal(provider.status, "error");
      assert.isTrue(provider.installed);
      assert.equal(provider.version, "1.0.102");
      assert.equal(commands[0], `${process.execPath} --no-auto-update --version`);
    }).pipe(
      Effect.provideService(CopilotSdk, {
        open: () =>
          Effect.fail(new CopilotSdkError({ operation: "start", reason: "unsupported_version" })),
      }),
      Effect.provideService(
        ChildProcessSpawner.ChildProcessSpawner,
        printing(
          "GitHub Copilot CLI 1.0.102.\nRun 'copilot update' to check for updates.",
          commands,
        ),
      ),
    );
  });
});
