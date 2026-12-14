import { assert, describe, it } from "@effect/vitest";
import {
  CommandId,
  MessageId,
  ProviderInstanceId,
  RunId,
  ThreadId,
  TurnItemId,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ServerCommand,
  type ServerProviderUsageLimits,
} from "@t3tools/contracts";
import type { ProviderInstance } from "@t3tools/provider-core/server/driver";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import { expect } from "vite-plus/test";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as Scheduler from "../scheduling/Scheduler.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as EventSink from "./EventSink.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ThreadManagement from "./ThreadManagementService.ts";
import * as UsageLimitRecoveryWorker from "./UsageLimitRecoveryWorker.ts";
import {
  makeRun,
  makeThread,
  runEvent,
  threadCreatedEvent,
  turnItemUpdatedEvent,
} from "../../testkit/PersistenceFixtures.ts";
import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import { limitRecoveryCommand } from "./usageLimitRecovery.ts";

const completedAt = DateTime.makeUnsafe("2026-10-20T10:00:00.000Z");
const checkedAt = "2026-10-20T10:01:00.000Z";
const nowMs = Date.parse(checkedAt);
const resetAt = "2026-10-21T10:00:00.000Z";
const thread: ProjectionStore.ProjectionLimitRecoveryCandidate = {
  id: ThreadId.make("limited"),
  providerInstanceId: ProviderInstanceId.make("codex"),
  status: "failed",
  lastErrorClass: "usage_limit",
  latestRunId: RunId.make("limited-run"),
  latestRunCompletedAt: completedAt,
  usageLimitResetAt: resetAt,
  archivedAt: null,
  settledOverride: null,
  pendingRuntimeRequest: null,
  updatedAt: completedAt,
  snoozedUntil: null,
  limitRecovery: {
    runId: RunId.make("limited-run"),
    resetAt,
    autoResume: true,
    requestId: CommandId.make("arm"),
  },
};
const limits: ServerProviderUsageLimits = {
  checkedAt,
  windows: [
    { id: "primary", kind: "session", label: "Session", usedPercent: 0 },
    { id: "secondary", kind: "weekly", label: "Weekly", usedPercent: 20 },
  ],
};

describe("usage-limit capacity recovery", () => {
  it("continues before the original deadline after a fresh capacity read", () => {
    const command = limitRecoveryCommand(thread, true, nowMs, false, limits);
    expect(command).toMatchObject({
      type: "message.dispatch",
      usageLimitContinuationOfRunId: thread.latestRunId,
      usageLimitResetConfirmedAt: checkedAt,
      usageLimitRecoveryRequestId: thread.limitRecovery!.requestId,
    });
    expect(limitRecoveryCommand(thread, true, nowMs + 1000, false, limits)?.commandId).toBe(
      command?.commandId,
    );
  });

  it.each([
    { ...limits, checkedAt: DateTime.formatIso(completedAt) },
    { ...limits, checkedAt: "2026-10-20T09:59:00.000Z" },
    { ...limits, checkedAt: "2026-10-20T10:02:00.000Z" },
    { ...limits, windows: [] },
    { ...limits, unavailable: { reason: "probeFailed" as const } },
    {
      ...limits,
      windows: [
        ...limits.windows,
        { id: "monthly", kind: "monthly" as const, label: "Monthly", usedPercent: 100 },
      ],
    },
  ])("waits when capacity is unconfirmed: %j", (snapshot) => {
    expect(limitRecoveryCommand(thread, true, nowMs, false, snapshot)).toBeNull();
  });

  it("honors cancellation and manual snoozes while waking a recovery snooze", () => {
    const snoozed = { ...thread, snoozedUntil: DateTime.makeUnsafe(resetAt) };
    expect(limitRecoveryCommand(snoozed, true, nowMs, false, limits)).toBeNull();
    expect(
      limitRecoveryCommand(
        { ...snoozed, limitRecovery: { ...thread.limitRecovery!, snooze: true } },
        true,
        nowMs,
        false,
        limits,
      )?.type,
    ).toBe("message.dispatch");
    expect(
      limitRecoveryCommand(
        { ...thread, limitRecovery: { ...thread.limitRecovery!, autoResume: false } },
        true,
        nowMs,
        false,
        limits,
      ),
    ).toBeNull();
    expect(
      limitRecoveryCommand(
        { ...thread, latestRunCompletedAt: DateTime.makeUnsafe(checkedAt) },
        true,
        nowMs,
        false,
        limits,
      ),
    ).toBeNull();
  });

  it.effect("uses the destination provider snapshot in the recovery sweep", () =>
    Effect.gen(function* () {
      const startMs = Date.parse("2026-10-20T10:01:00.000Z");
      yield* TestClock.setTime(startMs);
      const now = DateTime.makeUnsafe(startMs);
      const freshLimits = { ...limits, checkedAt: DateTime.formatIso(now) };
      const commands = yield* Queue.unbounded<OrchestrationV2ServerCommand>();
      const seenAvailable = yield* Ref.make<ReadonlyArray<ReadonlyArray<ProviderInstanceId>>>([]);
      const resetIso = DateTime.formatIso(DateTime.add(now, { days: 1 }));
      const failedAt = DateTime.subtract(now, { minutes: 1 });
      const settings = {
        autoResumeLimitedThreads: true,
        snoozeLimitedThreads: false,
      };
      const provider = {
        instanceId: thread.providerInstanceId,
        enabled: true,
        snapshot: { getSnapshot: Effect.succeed({ usageLimits: freshLimits }) },
      } as ProviderInstance;
      const databaseLayer = SqlitePersistence.layerMemory;
      const baseRuntime = ProviderReplayHarness.layerWithRegistry(
        { name: "usage-limit-capacity-sweep" },
        ProviderAdapterRegistry.layerFromAdapters([]),
        { databaseLayer, runEffectWorker: false, settings },
      );
      const observedProjectionStore = Layer.effect(
        ProjectionStore.ProjectionStoreV2,
        Effect.map(ProjectionStore.ProjectionStoreV2, (store) =>
          ProjectionStore.ProjectionStoreV2.of({
            ...store,
            getLimitRecoveryCandidates: (options) =>
              Ref.update(seenAvailable, (all) => [
                ...all,
                options.availableProviderInstanceIds ?? [],
              ]).pipe(Effect.andThen(store.getLimitRecoveryCandidates(options))),
          }),
        ),
      ).pipe(Layer.provide(baseRuntime));
      const observedThreads = Layer.effect(
        ThreadManagement.ThreadManagementService,
        Effect.map(ThreadManagement.ThreadManagementService, (service) =>
          ThreadManagement.ThreadManagementService.of({
            ...service,
            dispatch: (command) =>
              Queue.offer(commands, command).pipe(Effect.as({ sequence: 1, storedEvents: [] })),
          }),
        ),
      ).pipe(Layer.provide(baseRuntime));
      const instanceRegistry = Layer.effect(
        ProviderInstanceRegistry.ProviderInstanceRegistry,
        Effect.map(ProviderInstanceRegistry.ProviderInstanceRegistry, (registry) =>
          ProviderInstanceRegistry.ProviderInstanceRegistry.of({
            ...registry,
            listInstances: Effect.succeed([provider]),
          }),
        ),
      ).pipe(Layer.provide(ProviderInstanceRegistry.layerEmpty));
      const workerDeps = Layer.mergeAll(
        baseRuntime,
        observedProjectionStore,
        observedThreads,
        instanceRegistry,
        Scheduler.layer,
        ServerSettings.layerTest(settings),
      );
      yield* Effect.gen(function* () {
        const sink = yield* EventSink.EventSinkV2;
        yield* sink.write({
          events: [
            threadCreatedEvent(
              "event:capacity-sweep:thread",
              makeThread(thread.id, failedAt, {
                providerInstanceId: thread.providerInstanceId,
                updatedAt: failedAt,
                limitRecovery: {
                  runId: thread.latestRunId!,
                  resetAt: resetIso,
                  autoResume: true,
                  requestId: thread.limitRecovery!.requestId,
                },
              }),
              failedAt,
            ),
            runEvent(
              "event:capacity-sweep:run",
              "run.created",
              makeRun(thread.id, thread.latestRunId!, failedAt, {
                status: "failed",
                completedAt: failedAt,
              }),
              failedAt,
            ),
            turnItemUpdatedEvent(
              "event:capacity-sweep:error",
              {
                id: TurnItemId.make("item:capacity-sweep:error"),
                threadId: thread.id,
                runId: thread.latestRunId!,
                nodeId: null,
                providerThreadId: null,
                providerTurnId: null,
                nativeItemRef: null,
                parentItemId: null,
                ordinal: 1,
                status: "failed",
                title: null,
                startedAt: failedAt,
                completedAt: failedAt,
                updatedAt: failedAt,
                type: "error",
                failure: {
                  class: "usage_limit",
                  message: "Plan limit reached.",
                  resetAt: resetIso,
                  code: "usageLimitExceeded",
                  retryable: null,
                },
              },
              failedAt,
            ),
          ],
        });
        yield* Layer.build(UsageLimitRecoveryWorker.layer);
        const dispatched = yield* Queue.take(commands);
        assert.deepEqual(yield* Ref.get(seenAvailable), [[thread.providerInstanceId]]);
        expect(dispatched).toMatchObject({
          type: "message.dispatch",
          usageLimitResetConfirmedAt: freshLimits.checkedAt,
        });
      }).pipe(Effect.provide(workerDeps));
    }).pipe(Effect.scoped),
  );
});

it.effect("idle sweeps skip SQL until the next wake time or a relevant event", () =>
  Effect.gen(function* () {
    const startMs = Date.parse("2026-07-01T09:00:00.000Z");
    yield* TestClock.setTime(startMs);
    const startAt = DateTime.makeUnsafe(startMs);
    const queries = yield* Queue.unbounded<number>();
    const settings = {
      autoResumeLimitedThreads: true,
      snoozeLimitedThreads: false,
    };

    const databaseLayer = SqlitePersistence.layerMemory;
    const baseRuntime = ProviderReplayHarness.layerWithRegistry(
      { name: "usage-limit-recovery-worker" },
      ProviderAdapterRegistry.layerFromAdapters([]),
      { databaseLayer, runEffectWorker: false, settings },
    );
    const observedProjectionStore = Layer.effect(
      ProjectionStore.ProjectionStoreV2,
      Effect.gen(function* () {
        const store = yield* ProjectionStore.ProjectionStoreV2;
        return ProjectionStore.ProjectionStoreV2.of({
          ...store,
          getLimitRecoveryCandidates: (now) =>
            Clock.currentTimeMillis.pipe(
              Effect.flatMap((nowMs) => Queue.offer(queries, nowMs - startMs)),
              Effect.andThen(store.getLimitRecoveryCandidates(now)),
            ),
        });
      }),
    ).pipe(Layer.provide(baseRuntime));

    const workerDeps = Layer.mergeAll(
      baseRuntime,
      observedProjectionStore,
      ProviderInstanceRegistry.layerEmpty,
      Scheduler.layer,
      ServerSettings.layerTest(settings),
    );

    const threadId = ThreadId.make("thread:limit-recovery-idle-sweep");
    const armedRunId = RunId.make("run:limit-recovery-armed");
    const failedRunId = RunId.make("run:limit-recovery-failed");

    yield* Effect.gen(function* () {
      const sink = yield* EventSink.EventSinkV2;
      // Seed one armed thread whose resetAt is 60s ahead so SQLite reports a 60s wake time.
      const thread = makeThread(threadId, startAt, {
        limitRecovery: {
          runId: armedRunId,
          resetAt: DateTime.formatIso(DateTime.makeUnsafe(startMs + 60_000)),
          autoResume: true,
        },
      });
      yield* sink.write({
        events: [
          threadCreatedEvent("event:limit-sweep:thread", thread, startAt),
          runEvent(
            "event:limit-sweep:armed-run",
            "run.created",
            makeRun(threadId, armedRunId, startAt, {
              status: "completed",
              completedAt: startAt,
            }),
            startAt,
          ),
        ],
      });

      yield* Layer.build(UsageLimitRecoveryWorker.layer);

      assert.equal(yield* Queue.take(queries), 0);
      // Eleven idle ticks before the recorded wake time, then the wake tick itself.
      yield* TestClock.adjust("60 seconds");
      assert.equal(yield* Queue.take(queries), 60_000);

      const streamingEvent: OrchestrationV2DomainEvent = turnItemUpdatedEvent(
        "event:limit-sweep:assistant-delta",
        {
          id: TurnItemId.make("item:limit-sweep:assistant"),
          threadId,
          runId: armedRunId,
          nodeId: null,
          providerThreadId: null,
          providerTurnId: null,
          nativeItemRef: null,
          parentItemId: null,
          ordinal: 1,
          status: "running",
          title: null,
          startedAt: DateTime.makeUnsafe(startMs + 60_000),
          completedAt: null,
          updatedAt: DateTime.makeUnsafe(startMs + 60_000),
          type: "assistant_message",
          messageId: MessageId.make("message:limit-sweep:assistant"),
          text: "working",
          streaming: true,
        },
        DateTime.makeUnsafe(startMs + 60_000),
      );
      yield* sink.write({ events: [streamingEvent] });
      yield* TestClock.adjust("30 seconds");

      const failedAt = DateTime.makeUnsafe(startMs + 90_000);
      yield* sink.write({
        events: [
          runEvent(
            "event:limit-sweep:failed-run",
            "run.updated",
            makeRun(threadId, failedRunId, failedAt, {
              ordinal: 2,
              status: "failed",
              completedAt: failedAt,
            }),
            failedAt,
          ),
        ],
      });
      yield* TestClock.adjust("5 seconds");
      // A streaming item does not wake the worker; the failed run does on the 95s tick.
      assert.equal(yield* Queue.take(queries), 95_000);
    }).pipe(Effect.provide(workerDeps));
  }),
);

describe("limitRecoveryCommand arming", () => {
  const HOUR_MS = 60 * 60 * 1000;
  const nowMs = Date.parse("2026-10-19T12:00:00.000Z");

  const failedThread = (failedAgoMs: number, resetAgoMs: number) => {
    const failedAt = DateTime.makeUnsafe(nowMs - failedAgoMs);
    const candidate: ProjectionStore.ProjectionLimitRecoveryCandidate = {
      id: ThreadId.make("thread:limited"),
      providerInstanceId: ProviderInstanceId.make("codex"),
      status: "failed",
      lastErrorClass: "usage_limit",
      usageLimitResetAt: DateTime.formatIso(DateTime.makeUnsafe(nowMs - resetAgoMs)),
      latestRunId: RunId.make("run:limited"),
      latestRunCompletedAt: failedAt,
      updatedAt: failedAt,
      archivedAt: null,
      settledOverride: null,
      pendingRuntimeRequest: null,
      limitRecovery: null,
      snoozedUntil: null,
    };
    return candidate;
  };

  it("does not freshly arm a failure whose reset passed days ago", () => {
    const thread = failedThread(5 * 24 * HOUR_MS, 4 * 24 * HOUR_MS);
    assert.isNull(limitRecoveryCommand(thread, true, nowMs));
    assert.isNull(limitRecoveryCommand(thread, true, nowMs, true));
  });

  it("still arms a failure whose reset only just passed", () => {
    const thread = failedThread(6 * HOUR_MS, HOUR_MS);
    const arm = limitRecoveryCommand(thread, true, nowMs);
    assert.equal(arm?.type, "thread.metadata.update");
  });
});
