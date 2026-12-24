import { EditStateManager } from "@pierre/diffs/edit";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { MergeConflictReadResult } from "@t3tools/contracts/mergeConflicts";
import {
  commonLines,
  computeMerge3,
  splitLines,
  type Merge3Lines,
  type Merge3Result,
} from "@t3tools/shared/merge3";

import { createMergeModel, MergeTimeline } from "./mergeModel";
import { MergeViewController } from "./mergeViewController";

const MAX_RETAINED_SESSIONS = 20;
/**
 * The chunk timelines of merges whose editor drafts pierre keeps. A draft is only meaningful
 * together with the history-keyed chunk states, so the two are kept and dropped together.
 */
const retainedTimelines = new Map<string, MergeTimeline<object>>();

let nextInstance = 0;

/** What the merge view merges, from a git conflict or anything else with two versions. */
export interface MergeInput {
  /** Identifies these exact versions; a draft is only resumed for the same key. */
  readonly key: string;
  readonly path: string;
  readonly labels: { readonly ours: string; readonly theirs: string };
  /** The common ancestor; null when there is none, so the shared lines stand in for it. */
  readonly base: string | null;
  readonly ours: string;
  readonly theirs: string;
}

/** A read of a text file with both sides present; never one with a `fileLevelReason`. */
export function gitConflictMergeInput(
  environmentId: EnvironmentId,
  cwd: string,
  file: MergeConflictReadResult,
): MergeInput {
  const { base, ours, theirs } = file.expected.stages;
  return {
    key: [
      "merge",
      environmentId,
      cwd,
      file.path,
      base ?? "-",
      ours ?? "-",
      theirs ?? "-",
      file.expected.workingCopyHash ?? "-",
    ].join("\0"),
    path: file.path,
    labels: file.labels,
    base: file.base,
    ours: file.ours ?? "",
    theirs: file.theirs ?? "",
  };
}

export interface MergeSession {
  readonly editStateKey: string;
  readonly lines: Merge3Lines;
  readonly merge: Merge3Result;
  readonly timeline: MergeTimeline<object>;
  readonly controller: MergeViewController;
}

/** One merge computation per load: the three-way merge, its chunk timeline, and the pane controller. */
export function createMergeSession(source: MergeInput): MergeSession {
  const editStateKey = source.key;
  const input = {
    base: source.base ?? commonLines(source.ours, source.theirs),
    ours: source.ours,
    theirs: source.theirs,
  };
  const lines: Merge3Lines = {
    base: splitLines(input.base),
    ours: splitLines(input.ours),
    theirs: splitLines(input.theirs),
  };
  const merge = computeMerge3(input, { resolveSimple: true });
  const model = createMergeModel(lines, merge);

  const retained = EditStateManager.get("file", editStateKey);
  let timeline = retainedTimelines.get(editStateKey);
  if (retained !== undefined && timeline === undefined) {
    // A draft without its chunk states cannot be reconciled; start over rather than guess.
    EditStateManager.clear("file", editStateKey);
  }
  if (retained === undefined || timeline === undefined) {
    timeline = new MergeTimeline<object>(model);
  }
  retainedTimelines.delete(editStateKey);
  retainedTimelines.set(editStateKey, timeline);
  for (const key of retainedTimelines.keys()) {
    if (retainedTimelines.size <= MAX_RETAINED_SESSIONS) break;
    retainedTimelines.delete(key);
  }

  const controller = new MergeViewController({
    lines,
    model: timeline.model,
    id: String(nextInstance++),
  });
  return {
    editStateKey,
    lines,
    merge,
    timeline,
    controller,
  };
}

/** After a successful apply the draft has nothing left to resume. */
export function discardMergeDraft(editStateKey: string) {
  retainedTimelines.delete(editStateKey);
  // The editor releases its session when the view unmounts, which is just after this runs.
  requestAnimationFrame(() => {
    EditStateManager.clear("file", editStateKey);
  });
}
