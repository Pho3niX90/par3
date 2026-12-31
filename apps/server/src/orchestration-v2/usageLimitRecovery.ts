import { CommandId, MessageId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2Command,
  OrchestrationV2LimitRecovery,
  OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import type { ServerProviderUsageLimits } from "@t3tools/contracts/providerUsageLimits";
import {
  isRefusedContinuationRetry,
  REFUSED_CONTINUATION_BACKOFF_MINUTES,
} from "@t3tools/shared/orchestrationV2ThreadError";
import * as DateTime from "effect/DateTime";
import {
  explicitlyRequested,
  LIMIT_RECOVERY_ARM_ID_PREFIX,
  LIMIT_RECOVERY_RESUME_ID_PREFIX,
} from "./LimitRecoveryRequest.ts";
import type * as ProjectionStore from "./ProjectionStore.ts";

export const hasAvailableCapacity = (limits: ServerProviderUsageLimits) =>
  limits.unavailable === undefined &&
  limits.windows.length > 0 &&
  limits.windows.every((window) => window.usedPercent < 100);

export const MAX_OVERDUE_ARM_MS = 24 * 60 * 60 * 1000;

const resumeIdentity = (threadId: string, runId: string) => `${threadId}:${runId}:`;

/** Whether the user chose the resume `recovery` holds. */
export function explicitLimitResume(
  recovery: OrchestrationV2LimitRecovery,
  runs: ReadonlyArray<OrchestrationV2Run>,
): boolean {
  if (recovery.explicitResume !== undefined) return recovery.explicitResume;
  // Older servers re-armed a refused resume under their own ID, whoever asked for it. The message
  // that started the refused run still names the request before it.
  let { runId, resetAt, requestId } = recovery;
  for (let refusals = 0; refusals <= REFUSED_CONTINUATION_BACKOFF_MINUTES.length; refusals++) {
    if (explicitlyRequested({ requestId })) return true;
    const run = runs.find((candidate) => candidate.id === runId);
    const sourceRunId = run?.usageLimitContinuationOfRunId;
    if (!run || !sourceRunId || !isRefusedContinuationRetry(run, resetAt)) return false;
    const prefix = LIMIT_RECOVERY_RESUME_ID_PREFIX + resumeIdentity(run.threadId, sourceRunId);
    const request = run.userMessageId.startsWith(prefix)
      ? /^(\d+):(.+)$/.exec(run.userMessageId.slice(prefix.length))
      : null;
    if (!request) return false;
    runId = sourceRunId;
    resetAt = DateTime.formatIso(DateTime.makeUnsafe(Number(request[1])));
    requestId = CommandId.make(request[2]!);
  }
  return false;
}

export function limitRecoveryCommand(
  thread: ProjectionStore.ProjectionLimitRecoveryCandidate,
  autoResume: boolean,
  nowMs: number,
  snooze = false,
  limits?: ServerProviderUsageLimits,
): OrchestrationV2Command | null {
  if (
    thread.status !== "failed" ||
    thread.lastErrorClass !== "usage_limit" ||
    !thread.latestRunId ||
    thread.archivedAt !== null ||
    thread.settledOverride === "settled" ||
    thread.pendingRuntimeRequest !== null
  )
    return null;
  if (thread.scheduledTaskFallback !== undefined) {
    if (thread.snoozedUntil != null && DateTime.toEpochMillis(thread.snoozedUntil) > nowMs)
      return null;
    return {
      type: "message.dispatch",
      commandId: CommandId.make(`scheduled-task-fallback:${thread.latestRunId}`),
      messageId: MessageId.make(`scheduled-task-fallback:${thread.latestRunId}`),
      threadId: thread.id,
      scheduledTaskFallbackOfRunId: thread.latestRunId,
      modelSelection: thread.scheduledTaskFallback,
      text: "The automation's primary provider reached its usage limit. Continue where it left off using the configured fallback model. Preserve completed work and check existing results before repeating actions.",
      attachments: [],
      dispatchMode: { type: "start_immediately" },
      createdBy: "user",
      creationSource: "server",
    };
  }
  if (!thread.usageLimitResetAt) return null;
  const resetMs = Date.parse(thread.usageLimitResetAt);
  // An already-expired window reported with a fresh failure cannot start a retry loop.
  if (
    !Number.isFinite(resetMs) ||
    resetMs <=
      DateTime.toEpochMillis(
        thread.latestRunCompletedAt ?? thread.latestRunRequestedAt ?? thread.updatedAt,
      )
  )
    return null;
  const identity = `${resumeIdentity(thread.id, thread.latestRunId)}${resetMs}`;
  const recovery = thread.limitRecovery;
  if (recovery?.runId !== thread.latestRunId || recovery.resetAt !== thread.usageLimitResetAt) {
    if (nowMs - resetMs > MAX_OVERDUE_ARM_MS) return null;
    // A per-thread resume of the run a refused continuation retries still applies.
    const resumes =
      (autoResume && !thread.lineage.workflowStep) ||
      (recovery?.autoResume === true && recovery.runId === thread.refusedContinuationOfRunId);
    if (!resumes && (!snooze || resetMs <= nowMs)) return null;
    return {
      type: "thread.metadata.update",
      commandId: CommandId.make(`${LIMIT_RECOVERY_ARM_ID_PREFIX}${identity}`),
      threadId: thread.id,
      limitRecovery: {
        runId: thread.latestRunId,
        resetAt: thread.usageLimitResetAt,
        autoResume: resumes,
        snooze: snooze && resetMs > nowMs,
      },
    };
  }
  if (recovery.autoResume && recovery.explicitResume === undefined && thread.lineage.workflowStep) {
    // Older servers armed workflow steps too. Arming again keeps only a resume the user chose.
    return {
      type: "thread.metadata.update",
      commandId: CommandId.make(`${LIMIT_RECOVERY_ARM_ID_PREFIX}${identity}`),
      threadId: thread.id,
      limitRecovery: { runId: recovery.runId, resetAt: recovery.resetAt, autoResume: true },
    };
  }
  // A reset credit can restore capacity before the failed turn's original deadline.
  // An older snapshot must never retry a newly limited turn.
  const resetConfirmed =
    limits !== undefined &&
    hasAvailableCapacity(limits) &&
    Date.parse(limits.checkedAt) >
      DateTime.toEpochMillis(thread.latestRunCompletedAt ?? thread.updatedAt) &&
    Date.parse(limits.checkedAt) <= nowMs;
  const recoverySnooze =
    recovery.snooze &&
    thread.snoozedUntil != null &&
    DateTime.toEpochMillis(thread.snoozedUntil) === resetMs;
  if (
    !recovery.autoResume ||
    (resetMs > nowMs && !resetConfirmed) ||
    (thread.snoozedUntil != null &&
      DateTime.toEpochMillis(thread.snoozedUntil) > nowMs &&
      !(resetConfirmed && recoverySnooze))
  )
    return null;
  const deliveryIdentity = `${identity}:${recovery.requestId ?? "legacy"}`;
  return {
    type: "message.dispatch",
    commandId: CommandId.make(`${LIMIT_RECOVERY_RESUME_ID_PREFIX}${deliveryIdentity}`),
    messageId: MessageId.make(`${LIMIT_RECOVERY_RESUME_ID_PREFIX}${deliveryIdentity}`),
    threadId: thread.id,
    usageLimitContinuationOfRunId: thread.latestRunId,
    ...(resetConfirmed ? { usageLimitResetConfirmedAt: limits.checkedAt } : {}),
    ...(recovery.requestId === undefined
      ? {}
      : { usageLimitRecoveryRequestId: recovery.requestId }),
    text: "Continue where you left off.",
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    createdBy: "agent",
    creationSource: "server",
  };
}
