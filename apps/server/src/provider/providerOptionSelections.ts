import type { ProviderOptionDescriptor, ProviderOptionSelection } from "@t3tools/contracts/model";
import { findProviderOptionConflict, selectableProviderOptionChoices } from "@t3tools/shared/model";

/**
 * Models without descriptors skip the descriptor checks (mirroring how model slugs are only
 * validated when the provider advertises models), but duplicate ids always fail: downstream
 * consumers disagree on whether the first or last value of a duplicated id wins.
 */
export function invalidOptionSelections(
  selections: ReadonlyArray<ProviderOptionSelection>,
  descriptors: ReadonlyArray<ProviderOptionDescriptor> | undefined,
): ReadonlyArray<string> {
  const problems: Array<string> = [];
  const seen = new Set<string>();
  for (const selection of selections) {
    if (seen.has(selection.id)) {
      problems.push(`Option ${selection.id} was specified more than once.`);
      continue;
    }
    seen.add(selection.id);
    if (descriptors === undefined) continue;
    const descriptor = descriptors.find((candidate) => candidate.id === selection.id);
    if (descriptor === undefined) {
      const known = descriptors.map((candidate) => candidate.id).join(", ");
      problems.push(`Unknown option ${selection.id}; supported options: ${known || "none"}.`);
      continue;
    }
    if (descriptor.type === "boolean" && typeof selection.value !== "boolean") {
      problems.push(`Option ${selection.id} expects a boolean value.`);
      continue;
    }
    if (
      descriptor.type === "select" &&
      !descriptor.options.some((choice) => choice.id === selection.value)
    ) {
      const choices = selectableProviderOptionChoices(descriptor)
        .map((choice) => choice.id)
        .join(", ");
      problems.push(`Option ${selection.id} must be one of: ${choices}.`);
    }
  }
  const conflict = findProviderOptionConflict(descriptors ?? [], selections);
  if (conflict !== undefined) {
    const [left, right] = conflict;
    problems.push(`${left.id}=${left.value} cannot run with ${right.id}=${right.value}.`);
  }
  return problems;
}
