import type { OrchestrationV2TurnItem } from "@t3tools/contracts";
import { compactDynamicToolOutput } from "@t3tools/shared/toolOutput";
import { resolveT3McpToolId } from "@t3tools/shared/t3McpToolPresentation";

export const REDACTED_SECRET_OUTPUT = "The value of this secret is not stored by Par3.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function redactSecretSetValueInRecord(record: Record<string, unknown>): Record<string, unknown> {
  let changed = false;
  const next: Record<string, unknown> = { ...record };
  if ("value" in next && next.value !== undefined) {
    next.value = REDACTED_SECRET_OUTPUT;
    changed = true;
  }
  if (isRecord(next.args) && "value" in next.args && next.args.value !== undefined) {
    next.args = { ...next.args, value: REDACTED_SECRET_OUTPUT };
    changed = true;
  }
  return changed ? next : record;
}

function redactSecretSetInput(input: unknown): unknown {
  if (input === undefined || input === null) return input;
  if (typeof input === "string") {
    try {
      const parsed: unknown = JSON.parse(input);
      if (isRecord(parsed)) {
        const redacted = redactSecretSetValueInRecord(parsed);
        return redacted === parsed ? input : JSON.stringify(redacted);
      }
    } catch {
      // Partial streaming JSON could carry an incomplete secret value.
    }
    return REDACTED_SECRET_OUTPUT;
  }
  if (isRecord(input)) {
    return redactSecretSetValueInRecord(input);
  }
  return input;
}

function proxiedToolTarget(input: unknown): string | null {
  if (isRecord(input)) {
    const target = typeof input.name === "string" ? input.name : undefined;
    return target === undefined ? null : resolveT3McpToolId(target);
  }
  if (typeof input === "string") {
    try {
      const parsed: unknown = JSON.parse(input);
      if (isRecord(parsed) && typeof parsed.name === "string") {
        return resolveT3McpToolId(parsed.name);
      }
    } catch {
      return null;
    }
  }
  return null;
}

function redactProxiedSecretSetInput(input: unknown): unknown {
  if (isRecord(input) && isRecord(input.arguments)) {
    const redactedArgs = redactSecretSetValueInRecord(input.arguments);
    return redactedArgs === input.arguments ? input : { ...input, arguments: redactedArgs };
  }
  if (typeof input === "string") {
    try {
      const parsed: unknown = JSON.parse(input);
      if (isRecord(parsed) && isRecord(parsed.arguments)) {
        const redactedArgs = redactSecretSetValueInRecord(parsed.arguments);
        return redactedArgs === parsed.arguments
          ? input
          : JSON.stringify({ ...parsed, arguments: redactedArgs });
      }
    } catch {
      return REDACTED_SECRET_OUTPUT;
    }
  }
  return input;
}

/**
 * The live agent sees `secret_get` outputs and `secret_set` inputs, but turn items are stored in
 * the event log and projection where any client that can read the thread can load them. Failures
 * on `secret_get` keep their output because they carry only the reason, never a value.
 */
export function redactSecretToolOutput(item: OrchestrationV2TurnItem): OrchestrationV2TurnItem {
  if (item.type !== "dynamic_tool") return item;
  const toolId = resolveT3McpToolId(item.toolName);
  if (toolId === "secret_get") {
    if (item.output === undefined || compactDynamicToolOutput(item.output)?.isError === true) {
      return item;
    }
    return { ...item, output: REDACTED_SECRET_OUTPUT };
  }
  if (toolId === "secret_set") {
    const redactedInput = redactSecretSetInput(item.input);
    return redactedInput === item.input ? item : { ...item, input: redactedInput };
  }
  // Deferred-proxy ACP agents invoke T3 tools through `tool_call({ name, arguments })`.
  if (
    item.toolName !== null &&
    (item.toolName === "tool_call" || item.toolName.endsWith("tool_call"))
  ) {
    const target = proxiedToolTarget(item.input);
    if (target === "secret_get") {
      if (item.output === undefined || compactDynamicToolOutput(item.output)?.isError === true) {
        return item;
      }
      return { ...item, output: REDACTED_SECRET_OUTPUT };
    }
    if (target === "secret_set") {
      const redactedInput = redactProxiedSecretSetInput(item.input);
      return redactedInput === item.input ? item : { ...item, input: redactedInput };
    }
  }
  return item;
}
