import {
  AuthDiagnosticsReadScope,
  AuthOrchestrationReadScope,
  AuthProvidersManageScope,
  sessionGrantsScope,
} from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { RelayClientEnvironmentRecord } from "@t3tools/contracts/relay";
import { resolveEnvironmentMachineKind } from "@t3tools/contracts/server";
import { UsageDay, type UsageSummary } from "@t3tools/contracts/usage";
import { WRAPPED_UNTIL } from "@t3tools/shared/wrappedEveryone";
import {
  type WrappedMachineSource,
  wrappedMachines,
  wrappedSpendSince,
} from "@t3tools/shared/wrappedMachines";
import {
  buildWrappedReport,
  WRAPPED_MIN_PROMPTS,
  type WrappedReport,
} from "@t3tools/shared/wrappedReport";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import type { EnvironmentPresentation } from "../connection/presentation.ts";
import { type createServerEnvironmentAtoms, isUnknownRequestTag } from "./server.ts";
import type { createEnvironmentSessionAtoms } from "./session.ts";
import { type UsageAccessPrompt, unansweredUsageAccessRequests } from "./usageAccess.ts";

export interface WrappedAtomOptions {
  readonly presentationsAtom: Atom.Atom<ReadonlyMap<EnvironmentId, EnvironmentPresentation>>;
  readonly sessionStateAtom: ReturnType<typeof createEnvironmentSessionAtoms>["sessionStateAtom"];
  readonly server: Pick<
    ReturnType<typeof createServerEnvironmentAtoms>,
    "configValueAtom" | "usageSummary" | "wrappedHistory"
  >;
}

type SessionState = Atom.Type<ReturnType<WrappedAtomOptions["sessionStateAtom"]>>;

const canReadWrapped = (session: Extract<SessionState, { readonly _tag: "Success" }>) =>
  sessionGrantsScope(session.value, AuthDiagnosticsReadScope) &&
  sessionGrantsScope(session.value, AuthOrchestrationReadScope);

/**
 * What a machine can add to Wrapped. `outdated` runs a T3 Code from before Wrapped, and `denied`
 * is connected without permission to read its history.
 */
export type WrappedMachineStatus =
  | "ready"
  | "loading"
  | "offline"
  | "outdated"
  | "denied"
  | "failed";

export interface EnvironmentWrappedStatus {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly status: WrappedMachineStatus;
}

/** The phones' start page. It is a slide, so it has one look in light and dark mode. */
export const WRAPPED_START = {
  bg: "#D5C4FF",
  water: "#C6B1FA",
  ink: "#1C1036",
  dim: "rgba(28,16,54,0.68)",
  accent: "#3B1A9E",
} as const;

export const T3_WORDMARK_PATH =
  "M4.48 58.8V14.26H12.42V18.1H13.57Q14.66 16.24 16.96 14.8Q19.26 13.36 23.55 13.36Q27.39 13.36 30.66 15.25Q33.92 17.14 35.9 20.78Q37.89 24.43 37.89 29.62V30.64Q37.89 35.82 35.9 39.47Q33.92 43.12 30.66 45.01Q27.39 46.9 23.55 46.9Q20.67 46.9 18.72 46.22Q16.77 45.55 15.58 44.5Q14.4 43.44 13.7 42.35H12.54V58.8ZM21.12 39.86Q24.9 39.86 27.36 37.46Q29.82 35.06 29.82 30.45V29.81Q29.82 25.2 27.33 22.8Q24.83 20.4 21.12 20.4Q17.41 20.4 14.91 22.8Q12.42 25.2 12.42 29.81V30.45Q12.42 35.06 14.91 37.46Q17.41 39.86 21.12 39.86Z M51.17 46.9Q47.78 46.9 45.09 45.71Q42.4 44.53 40.83 42.26Q39.26 39.98 39.26 36.72Q39.26 33.46 40.83 31.25Q42.4 29.04 45.18 27.92Q47.97 26.8 51.55 26.8H60.26V25.01Q60.26 22.77 58.85 21.33Q57.44 19.89 54.37 19.89Q51.36 19.89 49.89 21.26Q48.42 22.64 47.97 24.82L40.54 22.32Q41.31 19.89 43.01 17.87Q44.7 15.86 47.55 14.61Q50.4 13.36 54.5 13.36Q60.77 13.36 64.42 16.5Q68.06 19.63 68.06 25.58V37.42Q68.06 39.34 69.86 39.34H72.42V46H67.04Q64.67 46 63.14 44.85Q61.6 43.7 61.6 41.78V41.71H60.38Q60.13 42.48 59.23 43.73Q58.34 44.98 56.42 45.94Q54.5 46.9 51.17 46.9ZM52.58 40.37Q55.97 40.37 58.11 38.48Q60.26 36.59 60.26 33.46V32.82H52.13Q49.89 32.82 48.61 33.78Q47.33 34.74 47.33 36.46Q47.33 38.19 48.67 39.28Q50.02 40.37 52.58 40.37Z M74.3 46V14.26H82.24V17.84H83.39Q84.1 15.92 85.73 15.02Q87.36 14.13 89.54 14.13H93.38V21.3H89.41Q86.34 21.3 84.35 22.93Q82.37 24.56 82.37 27.95V46Z M103.5 26.48Q100.82 26.48 98.74 25.52Q96.67 24.57 95.5 22.79Q94.32 21 94.32 18.55V17.94H98.68V18.42Q98.68 20.32 100 21.46Q101.33 22.6 103.5 22.6Q105.71 22.6 106.92 21.55Q108.13 20.49 108.13 18.89V18.55Q108.13 17.47 107.58 16.79Q107.04 16.11 106.12 15.78Q105.2 15.46 104.05 15.46H99.29V10.7L106.97 6.62V6.08H94.94V2.2H111.8V7.98L104.63 11.79V12.33H105.88Q107.48 12.33 109 12.98Q110.51 13.62 111.49 14.97Q112.48 16.31 112.48 18.45V18.86Q112.48 21.17 111.36 22.89Q110.24 24.61 108.21 25.54Q106.19 26.48 103.5 26.48Z";

const STATUS_ORDER = ["ready", "loading", "outdated", "denied", "failed", "offline"] as const;

const byShortLabel = (a: { readonly label: string }, b: { readonly label: string }) =>
  a.label.trim().length - b.label.trim().length || a.label.localeCompare(b.label);

/** One row per machine name. A machine saved twice shows its better connection. */
export function deduplicateWrappedEnvironments<
  T extends Pick<EnvironmentWrappedStatus, "label" | "status">,
>(environments: readonly T[]): readonly T[] {
  const byLabel = new Map<string, T>();
  for (const env of environments) {
    const key = env.label.trim().toLowerCase();
    const existing = byLabel.get(key);
    if (!existing || STATUS_ORDER.indexOf(env.status) < STATUS_ORDER.indexOf(existing.status)) {
      byLabel.set(key, env);
    }
  }
  return Array.from(byLabel.values()).sort(byShortLabel);
}

/** The account's T3 Connect machines this device can still add: one per name, none already reachable. */
export function connectableWrappedEnvironments(
  saved: readonly EnvironmentWrappedStatus[],
  discovered: Iterable<{ readonly environment: RelayClientEnvironmentRecord }>,
): readonly RelayClientEnvironmentRecord[] {
  const savedIds = new Set(saved.map((env) => env.environmentId));
  const labels = new Set(
    saved.flatMap((env) => (env.status === "offline" ? [] : [env.label.trim().toLowerCase()])),
  );
  const connectable: RelayClientEnvironmentRecord[] = [];
  for (const { environment } of discovered) {
    const label = environment.label.trim().toLowerCase();
    if (savedIds.has(environment.environmentId) || labels.has(label)) continue;
    labels.add(label);
    connectable.push(environment);
  }
  return connectable.sort(byShortLabel);
}

/** Model names come from other machines, so no JSON may close its script or open another. */
const inlineJson = (json: string) => json.replaceAll("<", "\\u003c");

const inlineScript = (js: string) => js.replace(/<(\/script|!--)/gi, "<\\$1");

/** The generated Wrapped page as one HTML document, for a mobile app's web view. */
export function wrappedWebDocument(input: {
  readonly bundle: {
    readonly js: string;
    readonly css: string;
    readonly translations: Readonly<Record<string, string>>;
  };
  readonly report: WrappedReport;
  readonly appearance: "light" | "dark";
  readonly locale: string;
  readonly background: string;
  readonly insets?: { readonly top: number; readonly bottom: number };
  /** The app can put the card in the photo library, where its web view cannot copy an image. */
  readonly savesImages?: boolean;
}): string {
  const globals = {
    __WRAPPED_REPORT__: input.report,
    __WRAPPED_INSETS__: input.insets ?? { top: 0, bottom: 0 },
    __WRAPPED_APPEARANCE__: input.appearance,
    __WRAPPED_LOCALE__: input.locale,
    __WRAPPED_SAVES__: input.savesImages === true,
  };
  const translations = input.bundle.translations[input.locale] ?? "{}";
  // oxlint-disable-next-line t3code/no-untranslated-copy -- page markup, not copy
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover" />
  <style>
    html,body,#root{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:${input.background};-webkit-user-select:none;user-select:none}
  </style>
  <style>${input.bundle.css}</style>
</head>
<body>
  <div id="root"></div>
  <script>
    Object.assign(window,${inlineJson(JSON.stringify(globals))},{__WRAPPED_TRANSLATIONS__:${inlineJson(translations)}});
  </script>
  <script>${inlineScript(input.bundle.js)}</script>
</body>
</html>`;
}

export interface WrappedView {
  readonly environments: readonly EnvironmentWrappedStatus[];
  readonly isPending: boolean;
  /** A machine is still being read. The story can start without it once `isPending` ends. */
  readonly isLoading: boolean;
  /** Everything the ready machines know, as one year. Null while `isPending`. */
  readonly report: WrappedReport | null;
  /** Agents that wait for permission before their spend outside T3 Code can count. */
  readonly accessPrompts: ReadonlyArray<UsageAccessPrompt>;
}

/** How long the start page waits for every machine before it offers to start without the rest. */
const PATIENCE = "5 seconds";

/** A first scan of every agent's history can take minutes. The story starts without it after this. */
const USAGE_PATIENCE = "8 seconds";

const LAST_AT = Date.parse(WRAPPED_UNTIL) - 1;
const utcDay = (at: number) => UsageDay.make(DateTime.formatIsoDateUtc(DateTime.makeUnsafe(at)));

export function createWrappedViewAtom(options: WrappedAtomOptions) {
  return Atom.family((timeZone: string) => {
    // Adding up a year takes over 100 ms with many machines, and this atom follows every
    // connection, setting and usage update of each one.
    let built: {
      readonly histories: ReadonlyArray<WrappedMachineSource["history"]>;
      readonly report: WrappedReport;
    } | null = null;
    const buildReport = (histories: ReadonlyArray<WrappedMachineSource["history"]>) => {
      if (
        built?.histories.length !== histories.length ||
        histories.some((history, index) => history !== built?.histories[index])
      ) {
        built = { histories, report: buildWrappedReport(histories, timeZone) };
      }
      return built.report;
    };
    const patienceAtom = Atom.make(Effect.sleep(PATIENCE));
    // An answer starts a new scan, so each number of open questions has its own wait.
    const usagePatienceAtom = Atom.family((_openQuestions: number) =>
      Atom.make(Effect.sleep(USAGE_PATIENCE)),
    );
    return Atom.make((get): WrappedView => {
      const sources: WrappedMachineSource[] = [];
      const read = (
        environmentId: EnvironmentId,
        { connection, entry, serverConfig }: EnvironmentPresentation,
      ): WrappedMachineStatus => {
        const { label } = entry.target;
        const isConnected = connection.phase === "connected";
        const session = isConnected ? get(options.sessionStateAtom(environmentId)) : null;
        if (session?._tag === "Success" && !canReadWrapped(session)) return "denied";
        // A saved year answers at once, also for a machine that is offline now.
        const result = get(options.server.wrappedHistory({ environmentId, input: {} }));
        // Reading it again can fail, and the saved year is still good then.
        const history = Option.getOrNull(AsyncResult.value(result));
        if (history !== null) {
          sources.push({
            environmentId,
            label,
            kind: resolveEnvironmentMachineKind(serverConfig),
            history,
            usage: null,
            hasUnreadAgents: false,
          });
          // The story keeps the report it starts with, so a year with only UTC days waits for the
          // read that replaces it.
          const isReplacing =
            session !== null &&
            session._tag !== "Failure" &&
            result.waiting &&
            history.spend !== undefined &&
            history.spend.byQuarterHour === undefined;
          return isReplacing ? "loading" : "ready";
        }
        if (session === null) {
          // A manual retry starts at "connecting". Background backoff can last indefinitely.
          return connection.phase === "connecting" && serverConfig?.environment.alwaysOn !== false
            ? "loading"
            : "offline";
        }
        if (session._tag === "Initial") return "loading";
        if (session._tag !== "Success") return "failed";
        if (result._tag !== "Failure" || result.waiting) return "loading";
        return isUnknownRequestTag(result.cause) ? "outdated" : "failed";
      };
      const environments = Array.from(
        get(options.presentationsAtom),
        ([environmentId, presentation]): EnvironmentWrappedStatus => ({
          environmentId,
          label: presentation.entry.target.label,
          status: read(environmentId, presentation),
        }),
      );
      const isReading =
        environments.some(({ status }) => status === "loading") &&
        (sources.length === 0 || get(patienceAtom)._tag !== "Success");
      const report =
        isReading || sources.length === 0
          ? null
          : buildReport(sources.map(({ history }) => history));
      // Without a story, or a Spend slide to compare with, there is nothing to ask permission for.
      const since =
        report?.spend && report.prompts >= WRAPPED_MIN_PROMPTS
          ? wrappedSpendSince(sources.map(({ history }) => history))
          : null;
      const accessPrompts: UsageAccessPrompt[] = [];
      const counting = new Set<EnvironmentId>();
      const readUsage = (source: WrappedMachineSource, sinceAt: number): UsageSummary | null => {
        const { environmentId, label } = source;
        // Servers that old can read every agent's history without asking first.
        if (source.history.fromThreads === 1) return null;
        const session = get(options.sessionStateAtom(environmentId));
        if (session._tag === "Success" && !canReadWrapped(session)) return null;
        // As with its history, a machine that is offline counts what was read from it before.
        const result = get(
          options.server.usageSummary({
            environmentId,
            // T3 Code's own spend starts and ends on UTC days, so the rest has to as well.
            input: { sinceDay: utcDay(sinceAt), untilDay: utcDay(LAST_AT), timeZone: "UTC" },
          }),
        );
        if (session._tag === "Success" && (result._tag === "Initial" || result.waiting)) {
          counting.add(environmentId);
        }
        if (result._tag !== "Success") return null;
        const isScanning = result.value.sources.some(({ refreshing }) => refreshing);
        if (isScanning) counting.add(environmentId);
        for (const { instanceId, driver } of unansweredUsageAccessRequests({
          canAnswer:
            session._tag === "Success" &&
            sessionGrantsScope(session.value, AuthProvidersManageScope),
          summary: result.value,
          config: get(options.server.configValueAtom(environmentId)),
        })) {
          accessPrompts.push({ environmentId, environmentLabel: label, instanceId, driver });
        }
        // Half a scan would make T3 Code's share look too large.
        return isScanning ? null : result.value;
      };
      const counted =
        since === null
          ? sources
          : sources.map((source) => {
              const { environmentId } = source;
              const config = get(options.server.configValueAtom(environmentId));
              const usage = readUsage(source, since);
              return {
                ...source,
                usage,
                hasUnreadAgents:
                  accessPrompts.some((prompt) => prompt.environmentId === environmentId) ||
                  config?.providers.some(
                    ({ instanceId, enabled }) =>
                      enabled &&
                      config.settings.providerInstances[instanceId]?.usageAccess === "denied",
                  ) === true,
              };
            });
      const isPending =
        isReading ||
        (counting.size > 0 && get(usagePatienceAtom(accessPrompts.length))._tag !== "Success");
      const machines = wrappedMachines(counted);
      const shown = environments.map((env): EnvironmentWrappedStatus =>
        counting.has(env.environmentId) ? { ...env, status: "loading" } : env,
      );
      return {
        environments: shown,
        isPending,
        isLoading: shown.some(({ status }) => status === "loading"),
        accessPrompts,
        report:
          isPending || report === null ? null : { ...report, ...(machines ? { machines } : {}) },
      };
    }).pipe(Atom.withLabel(`wrapped:${timeZone}`));
  });
}
