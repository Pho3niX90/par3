import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Migrator from "effect/sql/Migrator";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import * as SqlError from "effect/sql/SqlError";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as DatabaseMigrationProgress from "./DatabaseMigrationProgress.ts";
import {
  DATABASE_MIGRATIONS_FINISHED_MESSAGE,
  DATABASE_MIGRATIONS_STARTED_MESSAGE,
  formatDatabaseMigrationProgress,
} from "@t3tools/shared/databaseMigrationLog";
import {
  reconciledV2PreviewHistory,
  reconcileV2PreviewMigration,
} from "./reconcileV2PreviewMigration.ts";

import Migration0001 from "./Migrations/001_OrchestrationEvents.ts";
import Migration0002 from "./Migrations/002_OrchestrationCommandReceipts.ts";
import Migration0003 from "./Migrations/003_CheckpointDiffBlobs.ts";
import Migration0004 from "./Migrations/004_ProviderSessionRuntime.ts";
import Migration0005 from "./Migrations/005_Projections.ts";
import Migration0006 from "./Migrations/006_ProjectionThreadSessionRuntimeModeColumns.ts";
import Migration0007 from "./Migrations/007_ProjectionThreadMessageAttachments.ts";
import Migration0008 from "./Migrations/008_ProjectionThreadActivitySequence.ts";
import Migration0009 from "./Migrations/009_ProviderSessionRuntimeMode.ts";
import Migration0010 from "./Migrations/010_ProjectionThreadsRuntimeMode.ts";
import Migration0011 from "./Migrations/011_OrchestrationThreadCreatedRuntimeMode.ts";
import Migration0012 from "./Migrations/012_ProjectionThreadsInteractionMode.ts";
import Migration0013 from "./Migrations/013_ProjectionThreadProposedPlans.ts";
import Migration0014 from "./Migrations/014_ProjectionThreadProposedPlanImplementation.ts";
import Migration0015 from "./Migrations/015_ProjectionTurnsSourceProposedPlan.ts";
import Migration0016 from "./Migrations/016_CanonicalizeModelSelections.ts";
import Migration0017 from "./Migrations/017_ProjectionThreadsArchivedAt.ts";
import Migration0018 from "./Migrations/018_ProjectionThreadsArchivedAtIndex.ts";
import Migration0019 from "./Migrations/019_ProjectionSnapshotLookupIndexes.ts";
import Migration0020 from "./Migrations/020_AuthAccessManagement.ts";
import Migration0021 from "./Migrations/021_AuthSessionClientMetadata.ts";
import Migration0022 from "./Migrations/022_AuthSessionLastConnectedAt.ts";
import Migration0023 from "./Migrations/023_ProjectionThreadShellSummary.ts";
import Migration0024 from "./Migrations/024_BackfillProjectionThreadShellSummary.ts";
import Migration0025 from "./Migrations/025_CleanupInvalidProjectionPendingApprovals.ts";
import Migration0026 from "./Migrations/026_CanonicalizeModelSelectionOptions.ts";
import Migration0027 from "./Migrations/027_ProviderSessionRuntimeInstanceId.ts";
import Migration0028 from "./Migrations/028_ProjectionThreadSessionInstanceId.ts";
import Migration0029 from "./Migrations/029_ProjectionThreadDetailOrderingIndexes.ts";
import Migration0030 from "./Migrations/030_ProjectionThreadShellArchiveIndexes.ts";
import Migration0031 from "./Migrations/031_AuthAuthorizationScopes.ts";
import Migration0032 from "./Migrations/032_AuthPairingProofKeyThumbprint.ts";
import Migration0033 from "./Migrations/033_ProjectionThreadsSettled.ts";
import Migration0034 from "./Migrations/034_ProjectionThreadsSnoozed.ts";
import Migration0035 from "./Migrations/035_ProjectionThreadTitleRegeneration.ts";
import Migration0036 from "./Migrations/036_ProjectionThreadsPinned.ts";
import Migration0037 from "./Migrations/037_ProjectionTurnsKeysetIndex.ts";
import Migration0038 from "./Migrations/038_ProjectionThreadsPinOrderKey.ts";
import Migration0039 from "./Migrations/039_ProjectionProjectsDefaultThreadEnvMode.ts";
import Migration0040 from "./Migrations/040_ProjectionProjectFaviconPath.ts";
import Migration0041 from "./Migrations/041_AuthSessionClientConnection.ts";
import Migration0042 from "./Migrations/042_ProjectionThreadLinkedPullRequest.ts";
import Migration0043 from "./Migrations/043_ProjectionThreadsUnsettledAt.ts";
import Migration0044 from "./Migrations/044_ClearAutomaticProjectModelDefaults.ts";
import Migration0045 from "./Migrations/045_ProjectionProjectsAutoPull.ts";
import Migration0046 from "./Migrations/046_RepairAutomaticSettlementTimestamps.ts";
import Migration0047 from "./Migrations/047_ProjectionProjectIcon.ts";
import Migration0048 from "./Migrations/048_ProjectionThreadBranchPullRequest.ts";
import Migration0049 from "./Migrations/049_ProjectionThreadsActiveOrderKey.ts";
import Migration0050 from "./Migrations/050_ProjectionThreadPullRequests.ts";
import Migration0051 from "./Migrations/051_ProjectionThreadMessageContext.ts";
import Migration0052 from "./Migrations/052_ProjectionThreadTitleState.ts";
import Migration0053 from "./Migrations/053_PullRequestFilesViewed.ts";
import Migration0054 from "./Migrations/054_ProjectionThreadsAutoSettleDisabledAt.ts";
import Migration0055 from "./Migrations/055_OrchestrationV2.ts";
import Migration0056 from "./Migrations/056_RemoveRedundantProjectionIndexes.ts";
import Migration0057 from "./Migrations/057_ScheduledTaskWebhooks.ts";
import Migration0058 from "./Migrations/058_WebhookRelayDeliveries.ts";
import Migration0059 from "./Migrations/059_McpAppModelContext.ts";
import Migration0060 from "./Migrations/060_ThreadSnapshotWindowIndexes.ts";
import Migration0061 from "./Migrations/061_PullRequestReviewGuides.ts";
import Migration0062 from "./Migrations/062_ThreadFailureLookupIndex.ts";
import Migration0063 from "./Migrations/063_DropUnusedV1Projections.ts";
import Migration0064 from "./Migrations/064_CanonicalizeThreadPullRequestLinks.ts";
import Migration0065 from "./Migrations/065_CodexUsageNativeTurnIndex.ts";
import Migration0066 from "./Migrations/066_RepairClientSettlementTimestamps.ts";
import Migration0067 from "./Migrations/067_ScheduledTaskFallback.ts";
import Migration0068 from "./Migrations/068_SpecMode.ts";
// Upstream numbers this 67; Par3 already used 67 and 68, so it runs as 69 here.
import Migration0069 from "./Migrations/067_WebhookDedupe.ts";
// Upstream numbers this 68; Par3 runs it as 70, after its own 67 to 69.
import Migration0070 from "./Migrations/068_ShellStopRequestIndex.ts";
// Upstream numbers this 69; Par3 runs it as 71, after its own 67 to 70.
import Migration0071 from "./Migrations/069_ThreadMessageSearch.ts";
// Upstream numbers these 70 to 72; Par3 runs them as 72 to 74, after its own 70 and 71.
import Migration0072 from "./Migrations/070_PeerLinks.ts";
import Migration0073 from "./Migrations/071_PeerLinkFence.ts";
import Migration0074 from "./Migrations/072_WaitingLinkRequestIndex.ts";
// Upstream numbers these 73 to 76; Par3 runs them as 75 to 78, after its own 70 and 71.
import Migration0075 from "./Migrations/073_ActiveTurnItemIndexes.ts";
import Migration0076 from "./Migrations/074_ExcludeAttachmentPlaceholdersFromSearch.ts";
import Migration0077 from "./Migrations/075_SubagentDeliveryState.ts";
import Migration0078 from "./Migrations/076_ProjectionProjectsPinArchive.ts";
// Upstream's 077 and 078; ids 79 and 80 here because the fork's own migrations hold the lower ones.
import Migration0079 from "./Migrations/077_RepairBooleanSettledOverride.ts";
import Migration0080 from "./Migrations/078_DropOrchestrationEventCorrelationIndex.ts";
// Upstream numbers this 79; Par3 runs it as 81.
import Migration0081 from "./Migrations/079_DelegatedRecoveryIndexes.ts";
// Upstream numbers this 80; Par3 runs it as 82.
import Migration0082 from "./Migrations/080_ScheduledTaskThreadMode.ts";
// Upstream numbers these 81 and 82; Par3 runs them as 83 and 84.
import Migration0083 from "./Migrations/081_ProjectionMessageSearchText.ts";
import Migration0084 from "./Migrations/082_TurnItemConversationIndex.ts";
// Upstream numbers these 83 to 88; Par3 runs them as 85 to 90.
import Migration0085 from "./Migrations/083_CommandReadIndexes.ts";
import Migration0086 from "./Migrations/084_LastExecutedRunIndex.ts";
import Migration0087 from "./Migrations/085_TurnItemCounts.ts";
import Migration0088 from "./Migrations/086_QueuedTurnInputIndex.ts";
import Migration0089 from "./Migrations/087_ProjectionProjectsCustomTitle.ts";
import Migration0090 from "./Migrations/088_TurnItemTypeStatusIndex.ts";
// Upstream numbers these 89 to 91; Par3 runs them as 91 to 93.
import Migration0091 from "./Migrations/089_ShellThreadReadIndexes.ts";
import Migration0092 from "./Migrations/090_AuthConnectDevices.ts";
import Migration0093 from "./Migrations/091_AuthConnectDeniedRequests.ts";
// Upstream numbers these 92 to 94; Par3 runs them as 94 to 96.
import Migration0094 from "./Migrations/092_QueuedTurnInputIndexJsonValid.ts";
import Migration0095 from "./Migrations/093_ProviderTurnAttemptIndex.ts";
import Migration0096 from "./Migrations/094_TurnItemMessageOrdinalIndex.ts";
// Upstream numbers these 95 to 98; Par3 runs them as 97 to 100.
import Migration0097 from "./Migrations/095_TurnItemInlineWorkOutput.ts";
import Migration0098 from "./Migrations/096_RepairStaleTitleRegeneration.ts";
import Migration0099 from "./Migrations/097_IssueTrackerBindings.ts";
import Migration0100 from "./Migrations/098_ActiveShellIndexIndexes.ts";
// Upstream numbers this 99; Par3 runs it as 101.
import Migration0101 from "./Migrations/099_BackgroundRecoveryIndexes.ts";
// Upstream numbers these 100 to 102; Par3 runs them as 102 to 104.
import Migration0102 from "./Migrations/100_TurnStartReadIndexes.ts";
import Migration0103 from "./Migrations/101_DelegatedTaskReadIndexes.ts";
import Migration0104 from "./Migrations/102_ThreadItemCounts.ts";
import Migration0105 from "./Migrations/103_IssueTrackerAdditionalScopes.ts";
import Migration0106 from "./Migrations/104_ProjectionProjectsTrackedFolders.ts";
import Migration0107 from "./Migrations/105_TaskFolders.ts";
// Upstream numbers this 106; Par3 runs it as 108.
import Migration0108 from "./Migrations/106_WorktreePathKeyIndex.ts";
// Upstream numbers this 107; Par3 runs it as 109.
import Migration0109 from "./Migrations/107_DeferredSlashCommandIndex.ts";
// Upstream numbers this 108; Par3 runs it as 110.
import Migration0110 from "./Migrations/108_AgentFeedback.ts";
// Upstream numbers these 109 to 111; Par3 runs them as 111 to 113.
import Migration0111 from "./Migrations/109_IssueTrackerAccounts.ts";
import Migration0112 from "./Migrations/110_Workflows.ts";
import Migration0113 from "./Migrations/111_SupersededRunAttemptIndex.ts";
// Upstream numbers these 112 to 115; Par3 runs them as 114 to 117.
import Migration0114 from "./Migrations/112_LayoutCommandApprovals.ts";
import Migration0115 from "./Migrations/113_WorkflowSkippedRuns.ts";
import Migration0116 from "./Migrations/114_WorkflowRunIndexes.ts";
import Migration0117 from "./Migrations/115_WorkflowRunTags.ts";
// Upstream numbers this 116; Par3 runs it as 118.
import Migration0118 from "./Migrations/116_ForkHistoryMembership.ts";
// Upstream numbers this 117; Par3 runs it as 119.
import Migration0119 from "./Migrations/117_WorkflowMailSender.ts";
// Upstream numbers this 118; Par3 runs it as 120.
import Migration0120 from "./Migrations/118_WorkflowPools.ts";
// Upstream numbers this 119; Par3 runs it as 121.
import Migration0121 from "./Migrations/119_WorkflowRunSubject.ts";
// Upstream numbers these 120 and 121; Par3 runs them as 122 and 123.
import Migration0122 from "./Migrations/120_PeerLinkReachabilityErrors.ts";
import Migration0123 from "./Migrations/121_AgentFeedbackErrorCode.ts";
// Upstream numbers this 122; Par3 runs it as 124.
import Migration0124 from "./Migrations/122_WorkflowOpenedRunReceipts.ts";
// Upstream numbers these 123 to 125; Par3 runs them as 125 to 127.
import Migration0125 from "./Migrations/123_WorkflowRunTagIndex.ts";
import Migration0126 from "./Migrations/124_PullRequestThreadIndex.ts";
import Migration0127 from "./Migrations/125_WorkflowRunReferenceLookup.ts";
// Upstream numbers this 126; Par3 runs it as 128.
import Migration0128 from "./Migrations/126_ScheduledTaskPendingOutcome.ts";
// Upstream numbers this 127; Par3 runs it as 129.
import Migration0129 from "./Migrations/127_ScheduledRunPromptIndex.ts";
// Upstream numbers these 128 and 129; Par3 runs them as 130 and 131.
import Migration0130 from "./Migrations/128_RunRestartContinuationIndex.ts";
import Migration0131 from "./Migrations/129_PendingSettleScripts.ts";
// Upstream numbers this 130; Par3 runs it as 132.
import Migration0132 from "./Migrations/130_CleanMessageSearchIndex.ts";
// Upstream numbers these 131 to 133; Par3 runs them as 133 to 135.
import Migration0133 from "./Migrations/131_WorkflowRunResultPreviews.ts";
import Migration0134 from "./Migrations/132_DropCommandReceiptSequenceIndex.ts";
import Migration0135 from "./Migrations/133_StripStoredToolOutputImageBytes.ts";
// Upstream numbers this 134; Par3 runs it as 136.
import Migration0136 from "./Migrations/134_RefreshLinkLabelSearchText.ts";
// Upstream numbers this 135; Par3 runs it as 137.
import Migration0137 from "./Migrations/135_ScheduledTaskGateScript.ts";
// Upstream numbers this 136; Par3 runs it as 138.
import Migration0138 from "./Migrations/136_DropUnusedNodeAndTurnItemIndexes.ts";
// Upstream numbers this 137; Par3 runs it as 139.
import Migration0139 from "./Migrations/137_EffectClaimIndex.ts";
// Upstream numbers these 138 to 145; Par3 runs them as 140 to 147.
import Migration0140 from "./Migrations/138_ActiveShellIndexDelegatedFrom.ts";
import Migration0141 from "./Migrations/139_TurnItemFoldPlanningIndexes.ts";
import Migration0142 from "./Migrations/140_LimitRecoveryWakeIndex.ts";
import Migration0143 from "./Migrations/141_PendingHandoffIndex.ts";
import Migration0144 from "./Migrations/142_ThreadWorktreeLookupIndex.ts";
import Migration0145 from "./Migrations/143_IssueThreadIndex.ts";
import Migration0146 from "./Migrations/144_ScheduledTaskSendMode.ts";
import Migration0147 from "./Migrations/145_SubagentResultTransferIndex.ts";
// Upstream numbers these 146 and 147; Par3 runs them as 148 and 149.
import Migration0148 from "./Migrations/146_EffectOutboxPruneIndex.ts";
import Migration0149 from "./Migrations/147_WorkflowStepThreadIndex.ts";
import Migration0150 from "./Migrations/148_HomeWidgets.ts";
import Migration0151 from "./Migrations/149_HomeWidgetInlineWorkOutput.ts";

const migrationEntries = [
  [1, "OrchestrationEvents", Migration0001],
  [2, "OrchestrationCommandReceipts", Migration0002],
  [3, "CheckpointDiffBlobs", Migration0003],
  [4, "ProviderSessionRuntime", Migration0004],
  [5, "Projections", Migration0005],
  [6, "ProjectionThreadSessionRuntimeModeColumns", Migration0006],
  [7, "ProjectionThreadMessageAttachments", Migration0007],
  [8, "ProjectionThreadActivitySequence", Migration0008],
  [9, "ProviderSessionRuntimeMode", Migration0009],
  [10, "ProjectionThreadsRuntimeMode", Migration0010],
  [11, "OrchestrationThreadCreatedRuntimeMode", Migration0011],
  [12, "ProjectionThreadsInteractionMode", Migration0012],
  [13, "ProjectionThreadProposedPlans", Migration0013],
  [14, "ProjectionThreadProposedPlanImplementation", Migration0014],
  [15, "ProjectionTurnsSourceProposedPlan", Migration0015],
  [16, "CanonicalizeModelSelections", Migration0016],
  [17, "ProjectionThreadsArchivedAt", Migration0017],
  [18, "ProjectionThreadsArchivedAtIndex", Migration0018],
  [19, "ProjectionSnapshotLookupIndexes", Migration0019],
  [20, "AuthAccessManagement", Migration0020],
  [21, "AuthSessionClientMetadata", Migration0021],
  [22, "AuthSessionLastConnectedAt", Migration0022],
  [23, "ProjectionThreadShellSummary", Migration0023],
  [24, "BackfillProjectionThreadShellSummary", Migration0024],
  [25, "CleanupInvalidProjectionPendingApprovals", Migration0025],
  [26, "CanonicalizeModelSelectionOptions", Migration0026],
  [27, "ProviderSessionRuntimeInstanceId", Migration0027],
  [28, "ProjectionThreadSessionInstanceId", Migration0028],
  [29, "ProjectionThreadDetailOrderingIndexes", Migration0029],
  [30, "ProjectionThreadShellArchiveIndexes", Migration0030],
  [31, "AuthAuthorizationScopes", Migration0031],
  [32, "AuthPairingProofKeyThumbprint", Migration0032],
  [33, "ProjectionThreadsSettled", Migration0033],
  [34, "ProjectionThreadsSnoozed", Migration0034],
  [35, "ProjectionThreadTitleRegeneration", Migration0035],
  [36, "ProjectionThreadsPinned", Migration0036],
  [37, "ProjectionTurnsKeysetIndex", Migration0037],
  [38, "ProjectionThreadsPinOrderKey", Migration0038],
  [39, "ProjectionProjectsDefaultThreadEnvMode", Migration0039],
  [40, "ProjectionProjectFaviconPath", Migration0040],
  [41, "AuthSessionClientConnection", Migration0041],
  [42, "ProjectionThreadLinkedPullRequest", Migration0042],
  [43, "ProjectionThreadsUnsettledAt", Migration0043],
  [44, "ClearAutomaticProjectModelDefaults", Migration0044],
  [45, "ProjectionProjectsAutoPull", Migration0045],
  [46, "RepairAutomaticSettlementTimestamps", Migration0046],
  [47, "ProjectionProjectIcon", Migration0047],
  [48, "ProjectionThreadBranchPullRequest", Migration0048],
  [49, "ProjectionThreadsActiveOrderKey", Migration0049],
  [50, "ProjectionThreadPullRequests", Migration0050],
  [51, "ProjectionThreadMessageContext", Migration0051],
  [52, "ProjectionThreadTitleState", Migration0052],
  [53, "PullRequestFilesViewed", Migration0053],
  [54, "ProjectionThreadsAutoSettleDisabledAt", Migration0054],
  // Preserve this migration's schema. Future V2 schema changes need new migrations.
  [55, "OrchestrationV2", Migration0055],
  [56, "RemoveRedundantProjectionIndexes", Migration0056],
  [57, "ScheduledTaskWebhooks", Migration0057],
  [58, "WebhookRelayDeliveries", Migration0058],
  [59, "McpAppModelContext", Migration0059],
  [60, "ThreadSnapshotWindowIndexes", Migration0060],
  [61, "PullRequestReviewGuides", Migration0061],
  [62, "ThreadFailureLookupIndex", Migration0062],
  [63, "DropUnusedV1Projections", Migration0063],
  [64, "CanonicalizeThreadPullRequestLinks", Migration0064],
  [65, "CodexUsageNativeTurnIndex", Migration0065],
  [66, "RepairClientSettlementTimestamps", Migration0066],
  [67, "ScheduledTaskFallback", Migration0067],
  [68, "SpecMode", Migration0068],
  [69, "WebhookDedupe", Migration0069],
  [70, "ShellStopRequestIndex", Migration0070],
  [71, "ThreadMessageSearch", Migration0071],
  [72, "PeerLinks", Migration0072],
  [73, "PeerLinkFence", Migration0073],
  [74, "WaitingLinkRequestIndex", Migration0074],
  [75, "ActiveTurnItemIndexes", Migration0075],
  [76, "ExcludeAttachmentPlaceholdersFromSearch", Migration0076],
  [77, "SubagentDeliveryState", Migration0077],
  [78, "ProjectionProjectsPinArchive", Migration0078],
  [79, "RepairBooleanSettledOverride", Migration0079],
  [80, "DropOrchestrationEventCorrelationIndex", Migration0080],
  [81, "DelegatedRecoveryIndexes", Migration0081],
  [82, "ScheduledTaskThreadMode", Migration0082],
  [83, "ProjectionMessageSearchText", Migration0083],
  [84, "TurnItemConversationIndex", Migration0084],
  [85, "CommandReadIndexes", Migration0085],
  [86, "LastExecutedRunIndex", Migration0086],
  [87, "TurnItemCounts", Migration0087],
  [88, "QueuedTurnInputIndex", Migration0088],
  [89, "ProjectionProjectsCustomTitle", Migration0089],
  [90, "TurnItemTypeStatusIndex", Migration0090],
  [91, "ShellThreadReadIndexes", Migration0091],
  [92, "AuthConnectDevices", Migration0092],
  [93, "AuthConnectDeniedRequests", Migration0093],
  [94, "QueuedTurnInputIndexJsonValid", Migration0094],
  [95, "ProviderTurnAttemptIndex", Migration0095],
  [96, "TurnItemMessageOrdinalIndex", Migration0096],
  [97, "TurnItemInlineWorkOutput", Migration0097],
  [98, "RepairStaleTitleRegeneration", Migration0098],
  [99, "IssueTrackerBindings", Migration0099],
  [100, "ActiveShellIndexIndexes", Migration0100],
  [101, "BackgroundRecoveryIndexes", Migration0101],
  [102, "TurnStartReadIndexes", Migration0102],
  [103, "DelegatedTaskReadIndexes", Migration0103],
  [104, "ThreadItemCounts", Migration0104],
  [105, "IssueTrackerAdditionalScopes", Migration0105],
  [106, "ProjectionProjectsTrackedFolders", Migration0106],
  [107, "TaskFolders", Migration0107],
  [108, "WorktreePathKeyIndex", Migration0108],
  [109, "DeferredSlashCommandIndex", Migration0109],
  [110, "AgentFeedback", Migration0110],
  [111, "IssueTrackerAccounts", Migration0111],
  [112, "Workflows", Migration0112],
  [113, "SupersededRunAttemptIndex", Migration0113],
  [114, "LayoutCommandApprovals", Migration0114],
  [115, "WorkflowSkippedRuns", Migration0115],
  [116, "WorkflowRunIndexes", Migration0116],
  [117, "WorkflowRunTags", Migration0117],
  [118, "ForkHistoryMembership", Migration0118],
  [119, "WorkflowMailSender", Migration0119],
  [120, "WorkflowPools", Migration0120],
  [121, "WorkflowRunSubject", Migration0121],
  [122, "PeerLinkReachabilityErrors", Migration0122],
  [123, "AgentFeedbackErrorCode", Migration0123],
  [124, "WorkflowOpenedRunReceipts", Migration0124],
  [125, "WorkflowRunTagIndex", Migration0125],
  [126, "PullRequestThreadIndex", Migration0126],
  [127, "WorkflowRunReferenceLookup", Migration0127],
  [128, "ScheduledTaskPendingOutcome", Migration0128],
  [129, "ScheduledRunPromptIndex", Migration0129],
  [130, "RunRestartContinuationIndex", Migration0130],
  [131, "PendingSettleScripts", Migration0131],
  [132, "CleanMessageSearchIndex", Migration0132],
  [133, "WorkflowRunResultPreviews", Migration0133],
  [134, "DropCommandReceiptSequenceIndex", Migration0134],
  [135, "StripStoredToolOutputImageBytes", Migration0135],
  [136, "RefreshLinkLabelSearchText", Migration0136],
  [137, "ScheduledTaskGateScript", Migration0137],
  [138, "DropUnusedNodeAndTurnItemIndexes", Migration0138],
  [139, "EffectClaimIndex", Migration0139],
  [140, "ActiveShellIndexDelegatedFrom", Migration0140],
  [141, "TurnItemFoldPlanningIndexes", Migration0141],
  [142, "LimitRecoveryWakeIndex", Migration0142],
  [143, "PendingHandoffIndex", Migration0143],
  [144, "ThreadWorktreeLookupIndex", Migration0144],
  [145, "IssueThreadIndex", Migration0145],
  [146, "ScheduledTaskSendMode", Migration0146],
  [147, "SubagentResultTransferIndex", Migration0147],
  [148, "EffectOutboxPruneIndex", Migration0148],
  [149, "WorkflowStepThreadIndex", Migration0149],
  [150, "HomeWidgets", Migration0150],
  [151, "HomeWidgetInlineWorkOutput", Migration0151],
] as const;

export const migrationManifest = migrationEntries.map(([id, name]) => [id, name] as const);

// Each of these scans or rewrites every turn item, event, or message: 141 (upstream 139) took 38s on a 10 GB
// database while the rest took milliseconds. Startup screens warn before these, so tag new ones.
const LONG_MIGRATION_IDS: ReadonlySet<number> = new Set([
  60, 62, 64, 66, 70, 71, 74, 75, 83, 84, 87, 88, 90, 94, 96, 97, 101, 132, 135, 136, 141, 151,
]);

const makeMigrationLoader = (throughId?: number) =>
  Migrator.fromRecord(
    Object.fromEntries(
      migrationEntries
        .filter(([id]) => throughId === undefined || id <= throughId)
        .map(([id, name, migration]) => [`${id}_${name}`, migration]),
    ),
  );

const FIRST_V2_MIGRATION_ID = 55;
const manifestNames = new Map<number, string>(migrationManifest);
export const BUILD_MIGRATION_HEAD = Math.max(...migrationManifest.map(([id]) => id));
type MigrationRow = { readonly id: number; readonly name: string };

// A track switch is safe only when this build knows the recorded V2 history. Older
// databases can have site-local migrations before V2, so those remain warnings.
export function checkMigrationHistory(
  recorded: ReadonlyArray<MigrationRow>,
  throughId = BUILD_MIGRATION_HEAD,
) {
  const unknown = recorded.findLast(
    ({ id }) => id >= FIRST_V2_MIGRATION_ID && !manifestNames.has(id),
  );
  if (unknown) {
    return {
      reason: `This Par3 build does not support database migration ${unknown.id}_${unknown.name}. Its latest migration is ${BUILD_MIGRATION_HEAD}. Start the build that wrote the database or update to a release that includes this migration.`,
    };
  }

  // Preview ids move before the migrator skips everything up to the highest recorded id.
  const history =
    throughId < FIRST_V2_MIGRATION_ID ? recorded : reconciledV2PreviewHistory(recorded);
  if (history === null) {
    return {
      reason:
        "Cannot upgrade V2 preview with unexpected later migrations. Start the build that wrote this database.",
    };
  }
  const latest = history.at(-1)?.id ?? 0;
  const names = new Map(history.map(({ id, name }) => [id, name]));
  for (const [id, name] of migrationManifest) {
    if (id < FIRST_V2_MIGRATION_ID || id > latest || id > throughId) continue;
    const actual = names.get(id);
    if (actual !== name) {
      return {
        reason: `This database's migration history would skip ${id}_${name} (recorded: ${actual ?? "nothing"}). Start the build that wrote it, or report this migration history so an upgrade path can be added.`,
      };
    }
  }
  return { history, latest, preview: history !== recorded };
}

export const checkMigrations = Effect.fn("checkMigrations")(function* (throughId?: number) {
  const sql = yield* SqlClient.SqlClient;
  const tables = yield* sql`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'effect_sql_migrations'
  `;
  if (tables.length === 0) return { latest: 0, preview: false };
  const recorded = yield* sql<MigrationRow>`
    SELECT migration_id AS id, name FROM effect_sql_migrations ORDER BY migration_id
  `;
  const result = checkMigrationHistory(recorded, throughId);
  if (result.reason !== undefined) {
    return yield* new Migrator.MigrationError({ kind: "BadState", message: result.reason });
  }
  const divergent = result.history.flatMap(({ id, name }) => {
    const expected = manifestNames.get(id);
    return expected === name ? [] : [`${id}:${name} (this build: ${expected ?? "unknown"})`];
  });
  if (divergent.length > 0) {
    yield* Effect.logWarning(
      "Database migration history diverges from this build; recorded migration ids are skipped, not reconciled by name.",
    ).pipe(Effect.annotateLogs({ divergent }));
  }
  return { latest: result.latest, preview: result.preview };
});

export const isDatabaseBusy = (cause: unknown) =>
  SqlError.isSqlError(cause) && cause.reason._tag === "LockTimeoutError";

// Closing a writer can checkpoint a WAL left by a crashed server, even without a single write.
export const checkDatabaseFile = Effect.fn("checkDatabaseFile")(function* (
  filename: string,
  options?: {
    readonly writerWorker?: boolean;
    readonly sqliteClientLayer?: typeof NodeSqliteClient.layer;
  },
) {
  const clientLayer = options?.sqliteClientLayer ?? NodeSqliteClient.layer;
  yield* checkMigrations().pipe(
    Effect.provide(
      clientLayer({
        ...(options?.writerWorker === undefined ? {} : { writerWorker: options.writerWorker }),
        filename,
        readonly: true,
      }),
    ),
  );
});

const run = Migrator.make({});

export interface RunMigrationsOptions {
  readonly toMigrationInclusive?: number | undefined;
}

export const runMigrations = Effect.fn("runMigrations")(function* ({
  toMigrationInclusive,
}: RunMigrationsOptions = {}) {
  const progress = yield* Effect.serviceOption(DatabaseMigrationProgress.DatabaseMigrationProgress);
  const { latest: latestRecordedId, preview } = yield* checkMigrations(toMigrationInclusive);
  // The desktop waits past its readiness budget until the finished line follows this one.
  if (preview || latestRecordedId < (toMigrationInclusive ?? BUILD_MIGRATION_HEAD)) {
    yield* Effect.log(DATABASE_MIGRATIONS_STARTED_MESSAGE);
  }
  const previewMigrations = preview ? yield* reconcileV2PreviewMigration() : [];
  const pending = migrationEntries.filter(
    ([id]) =>
      id > latestRecordedId && (toMigrationInclusive === undefined || id <= toMigrationInclusive),
  );
  // One transaction per migration: an index build on a large database can take minutes, and a
  // restart then resumes after the last finished migration instead of rolling all of them back.
  const executedMigrations: Array<readonly [id: number, name: string]> = [...previewMigrations];
  yield* Effect.gen(function* () {
    for (const [index, [id, name]] of pending.entries()) {
      const step = {
        current: index + 1,
        total: pending.length,
        ...(LONG_MIGRATION_IDS.has(id) ? { long: true } : {}),
      };
      if (Option.isSome(progress)) {
        yield* Ref.set(progress.value.current, step);
      }
      if (latestRecordedId > 0) {
        yield* Effect.log(formatDatabaseMigrationProgress(step)).pipe(
          Effect.annotateLogs({
            migration: `${id}_${name}`,
            progress: `${index + 1} of ${pending.length}`,
          }),
        );
      }
      executedMigrations.push(...(yield* run({ loader: makeMigrationLoader(id) })));
    }
  }).pipe(
    Effect.ensuring(Option.isSome(progress) ? Ref.set(progress.value.current, null) : Effect.void),
  );
  const migrations = executedMigrations.map(([id, name]) => `${id}_${name}`);
  yield* migrations.length === 0
    ? Effect.logDebug("Database schema is current")
    : Effect.log(DATABASE_MIGRATIONS_FINISHED_MESSAGE).pipe(Effect.annotateLogs({ migrations }));

  return executedMigrations;
});
