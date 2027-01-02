import { TrimmedNonEmptyString } from "@t3tools/contracts/baseSchemas";
import { expandHomePath } from "@t3tools/provider-core/server/pathExpansion";
import {
  parseTimestampMs,
  tokenCount,
  totalTokens,
  type ProviderUsageReader,
  type TranscriptUsageFormat,
  type UsageRecord,
} from "@t3tools/provider-core/server/usage";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import type { CopilotSettings } from "../settings.ts";

const ScanState = Schema.Struct({ sessionId: Schema.mutableKey(Schema.String) });
const NonEmpty = Schema.optional(Schema.NonEmptyString);
const Identity = {
  id: NonEmpty,
  timestamp: Schema.String,
  agentId: Schema.optional(Schema.Unknown),
};
const Tokens = {
  model: TrimmedNonEmptyString,
  inputTokens: Schema.optional(Schema.Unknown),
  outputTokens: Schema.optional(Schema.Unknown),
  cacheReadTokens: Schema.optional(Schema.Unknown),
  cacheWriteTokens: Schema.optional(Schema.Unknown),
  reasoningTokens: Schema.optional(Schema.Unknown),
};
const Entry = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("session.start"),
    data: Schema.Struct({ sessionId: Schema.NonEmptyString }),
  }),
  Schema.Struct({
    ...Identity,
    type: Schema.Literal("session.usage_record"),
    data: Schema.Struct({
      usage: Schema.Struct({
        ...Tokens,
        apiCallId: NonEmpty,
        accounting: Schema.optional(
          Schema.Struct({ sourceSessionId: NonEmpty, usageId: NonEmpty }),
        ),
      }),
    }),
  }),
  Schema.Struct({
    ...Identity,
    type: Schema.Literal("session.compaction_complete"),
    data: Schema.Struct({
      model: Schema.optional(TrimmedNonEmptyString),
      compactionTokensUsed: Schema.Struct({
        ...Tokens,
        model: Schema.optional(TrimmedNonEmptyString),
        requestCount: Schema.optional(Schema.Unknown),
      }),
    }),
  }),
]);
const decodeEntry = Schema.decodeUnknownOption(Entry);

function parseRecord(value: unknown, state: typeof ScanState.Type): readonly UsageRecord[] {
  const decoded = decodeEntry(value);
  if (Option.isNone(decoded)) return [];
  const entry = decoded.value;
  if (entry.type === "session.start") {
    state.sessionId = entry.data.sessionId;
    return [];
  }
  // Compactions omit their session, and a fork copies them under its own `session.start`. The main
  // agent's last call names the same session in every copy.
  if (
    entry.type === "session.usage_record" &&
    entry.agentId === undefined &&
    entry.data.usage.accounting?.sourceSessionId !== undefined
  ) {
    state.sessionId = entry.data.usage.accounting.sourceSessionId;
  }
  const { usage, model, sessionId, calls, usageId } =
    entry.type === "session.usage_record"
      ? {
          usage: entry.data.usage,
          model: entry.data.usage.model,
          sessionId: entry.data.usage.accounting?.sourceSessionId ?? state.sessionId,
          calls: 1,
          usageId: entry.data.usage.accounting?.usageId ?? entry.data.usage.apiCallId ?? entry.id,
        }
      : {
          usage: entry.data.compactionTokensUsed,
          model: entry.data.compactionTokensUsed.model ?? entry.data.model,
          sessionId: state.sessionId,
          calls: tokenCount(entry.data.compactionTokensUsed.requestCount),
          usageId: entry.id,
        };
  if (!model) return [];
  const timestampMs = parseTimestampMs(entry.timestamp);
  if (timestampMs === null) return [];

  // Copilot includes both cache counters in input and reasoning in output.
  const input = tokenCount(usage.inputTokens);
  const cachedInputTokens = Math.min(input, tokenCount(usage.cacheReadTokens));
  const cacheCreationTokens = Math.min(
    input - cachedInputTokens,
    tokenCount(usage.cacheWriteTokens),
  );
  const outputTokens = tokenCount(usage.outputTokens);
  const totals = {
    uncachedInputTokens: input - cachedInputTokens - cacheCreationTokens,
    cachedInputTokens,
    cacheCreationTokens,
    outputTokens,
    reasoningTokens: Math.min(outputTokens, tokenCount(usage.reasoningTokens)),
  };
  if (totalTokens(totals) === 0) return [];
  return [
    {
      provider: "copilot",
      timestampMs,
      model,
      rateModel: model,
      ...(calls > 1 ? { modelCalls: calls } : {}),
      sessionId,
      totals,
      // `cost` and `copilotUsage.totalNanoAiu` are Copilot billing units, not
      // USD, so leave cost to shared pricing.
      reportedCostUsd: null,
      speed: "standard",
      // Forks copy events, including subagent calls, with their original IDs.
      dedupeKey: usageId === undefined ? null : JSON.stringify(["copilot", usageId]),
    },
  ];
}

const tokenFields = {
  model: true,
  inputTokens: true,
  outputTokens: true,
  cacheReadTokens: true,
  cacheWriteTokens: true,
  reasoningTokens: true,
} as const;

export const copilotUsageFormat: TranscriptUsageFormat<typeof ScanState.Type> = {
  state: { initial: () => ({ sessionId: "" }), schema: ScanState },
  selectFields: {
    type: true,
    id: true,
    timestamp: true,
    agentId: true,
    data: {
      sessionId: true,
      usage: {
        ...tokenFields,
        apiCallId: true,
        accounting: { sourceSessionId: true, usageId: true },
      },
      model: true,
      compactionTokensUsed: { ...tokenFields, requestCount: true },
    },
  },
  usageMarkers: ['"session.start"', '"session.usage_record"', '"session.compaction_complete"'],
  parseLine: (line, state) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return [];
    }
    return parseRecord(parsed, state);
  },
  parseProjected: parseRecord,
};

export const copilotUsageReader: ProviderUsageReader<CopilotSettings, Path.Path> = {
  kind: "transcripts",
  provider: "copilot",
  format: copilotUsageFormat,
  directories: Effect.fn("copilotUsageReader.directories")(function* ({ environment }) {
    const path = yield* Path.Path;
    const home =
      ((yield* HostProcess.Platform) === "win32" ? environment.USERPROFILE : environment.HOME) ||
      (yield* HostProcess.HomeDirectory);
    // The CLI uses COPILOT_HOME in place of ~/.copilot.
    const root = environment.COPILOT_HOME?.trim() || path.join(home, ".copilot");
    return [
      { dir: path.resolve(expandHomePath(root, home), "session-state"), fileName: "events.jsonl" },
    ];
  }),
};
