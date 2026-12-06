import {
  McpCapabilityUnavailableError,
  OrchestratorMcpFailure,
  SecretRef,
  VaultEntry,
  VaultError,
  VaultExpiryDuration,
  VaultSecretName,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as SecretRequests from "../../../secrets/SecretRequests.ts";
import * as VaultService from "../../../vault/VaultService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ThreadManagementService.ThreadManagementService,
  SecretRequests.SecretRequests,
  VaultService.VaultService,
];

const failure = Schema.Union([VaultError, OrchestratorMcpFailure, McpCapabilityUnavailableError]);

const VaultListTool = Tool.make("vault_list", {
  description:
    "List the secrets in the user's Par3 vault: names, descriptions, expiry, and whether agents may read them. Never returns values. Prefer using a secret by reference: settings fields such as provider environment variables and shared MCP server headers accept `vault:NAME`, which Par3 fills in on the server.",
  success: Schema.Struct({ entries: Schema.Array(VaultEntry) }),
  failure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "List vault secrets")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const SecretGetTool = Tool.make("secret_get", {
  description:
    "Read a secret's value from the user's Par3 vault. Only secrets the user marked as readable by agents, and only from a full-access thread; every read is recorded for the user. Use this only when a value must appear in a command or file. The value lands in this conversation, so never echo it back, write it to the repository, or pass it to another agent.",
  parameters: Schema.Struct({ name: VaultSecretName }),
  success: Schema.Struct({ name: Schema.String, value: Schema.String }),
  failure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Read a vault secret")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const SecretSetTool = Tool.make("secret_set", {
  description:
    "Store or update a credential in the user's Par3 vault, with optional auto-expiry (`expiresIn`: days, weeks, months, or years; `null` for no expiry). Live full-access thread only; every write is audited. A new secret is readable by agents via `secret_get`; replacing an existing one keeps its setting. Prefer `secretRef` from `request_secret` when the user provides the secret, or pass `value` when generated or obtained here. Pass `overwrite: true` to replace an existing secret.",
  parameters: Schema.Struct({
    name: VaultSecretName,
    value: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(64 * 1024))).annotate({
      description:
        "Credential value to store. Prefer `secretRef` from `request_secret` when the user provides it.",
    }),
    secretRef: Schema.optionalKey(SecretRef).annotate({
      description:
        "One-use `secretRef` from `request_secret`; Par3 stores the secret directly without putting it in context.",
    }),
    description: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(500))),
    expiresIn: Schema.optionalKey(Schema.NullOr(VaultExpiryDuration)).annotate({
      description:
        "Auto-expire after `{ value, unit }` (`days`, `weeks`, `months`, or `years`), or `null` for no expiry.",
    }),
    overwrite: Schema.optionalKey(Schema.Boolean).annotate({
      description: "Must be true to replace an existing secret with the same name. Default false.",
    }),
  }),
  success: Schema.Struct({ entry: VaultEntry, created: Schema.Boolean }),
  failure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Store a vault secret")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const VaultToolkit = Toolkit.make(VaultListTool, SecretGetTool, SecretSetTool);
