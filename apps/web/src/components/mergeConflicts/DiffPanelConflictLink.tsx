import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT, useMessages, plural, part } from "gt-react";
import { mergeOperationNoun } from "@t3tools/client-runtime/state/merge-conflict-state";

import { useRightPanelStore } from "~/rightPanelStore";
import { Button } from "../ui/button";
import {
  useRepositoriesConflictState,
  useThreadConflictRepositories,
} from "./useThreadConflictRepositories";

/** A diff of a half-merged tree is misleading, so the diff points at the resolver first. */
export function DiffPanelConflictLink(props: { readonly threadRef: ScopedThreadRef | null }) {
  const gt = useGT();
  const m = useMessages();
  const { environmentId, repositories } = useThreadConflictRepositories(props.threadRef);
  const state = useRepositoriesConflictState(environmentId, repositories);
  const threadRef = props.threadRef;
  if (!state.needsResolution || threadRef === null) return null;
  const noun = mergeOperationNoun(state.operation, m);
  return (
    <div className="flex items-center gap-2 border-b border-border/60 px-3 py-1.5 text-xs text-muted-foreground">
      <span className="min-w-0 flex-1 truncate">
        {state.canContinue
          ? gt`A ${{ noun }} is ready to continue.`
          : gt`${plural({ count: state.conflictCount }, { one: part`A ${{ noun }} is in progress with ${{ count: state.conflictCount }} conflict.`, other: part`A ${{ noun }} is in progress with ${{ count: state.conflictCount }} conflicts.` })}`}
      </span>
      <Button
        size="xs"
        variant="link"
        onClick={() => useRightPanelStore.getState().open(threadRef, "merge")}
      >
        {state.canContinue ? gt`Continue ${{ noun }}` : gt`Resolve conflicts`}
      </Button>
    </div>
  );
}
