import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT, useMessages, plural, part } from "gt-react";
import { mergeOperationNoun } from "@t3tools/client-runtime/state/merge-conflict-state";

import { useRightPanelStore } from "~/rightPanelStore";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { Button } from "../ui/button";
import {
  useRepositoriesConflictState,
  useThreadConflictRepositories,
} from "./useThreadConflictRepositories";

/**
 * Shown in the thread header while a merge, rebase, cherry-pick or revert is waiting on the user,
 * summing the repositories the thread works in.
 */
export function ThreadConflictChip(props: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const m = useMessages();
  const { environmentId, repositories } = useThreadConflictRepositories(props.threadRef);
  const state = useRepositoriesConflictState(environmentId, repositories);
  if (!state.needsResolution) return null;
  const label = state.canContinue
    ? gt`Continue ${{ noun: mergeOperationNoun(state.operation, m) }}`
    : gt`${plural({ count: state.conflictCount }, { one: part`${{ count: state.conflictCount }} conflict`, other: part`${{ count: state.conflictCount }} conflicts` })}`;
  return (
    <Button
      size="xs"
      variant="warning-outline"
      className="shrink-0"
      aria-label={gt`Resolve conflicts: ${{ label }}`}
      onClick={() => useRightPanelStore.getState().open(props.threadRef, "merge")}
    >
      <PullRequestGlyph.merged aria-hidden />
      {label}
    </Button>
  );
}
