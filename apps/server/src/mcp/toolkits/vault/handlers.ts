import { VaultError } from "@t3tools/contracts/vault";
import * as Effect from "effect/Effect";

import * as SecretRequests from "../../../secrets/SecretRequests.ts";
import * as SpecService from "../../../specs/SpecService.ts";
import * as VaultService from "../../../vault/VaultService.ts";
import { fencingLinkOrigin } from "../../linkOrigin.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { loadCaller } from "../../threadAccess.ts";
import { VaultToolkit } from "./tools.ts";

export const layer = McpToolAccess.toLayer(VaultToolkit, {
  vault_list: McpToolAccess.readsAsCaller(() =>
    Effect.gen(function* () {
      yield* McpInvocationContext.requireMcpCapability("vault");
      const vault = yield* VaultService.VaultService;
      return { entries: (yield* vault.list).entries };
    }),
  ),
  // Reading puts the value in the conversation, so it is limited to threads already trusted to
  // run anything without asking; the per-secret switch is the user's consent to share it at all.
  secret_get: McpToolAccess.readsAsLiveCaller((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.requireMcpCapability("vault");
      const thread = yield* McpInvocationContext.requireThreadScope(scope, "secret_get");
      const caller = yield* loadCaller();
      const allowed =
        caller.scope.client === undefined &&
        caller.limits.runtimeMode === "full-access" &&
        caller.limits.interactionMode === "default";
      const vault = yield* VaultService.VaultService;
      const value = yield* vault.readForAgent(
        input.name,
        {
          threadId: thread.thread.threadId,
          providerInstanceId: thread.thread.providerInstanceId,
        },
        allowed,
      );
      return { name: input.name, value };
    }),
  ),
  // Writing mutates environment-wide secrets that sync across vault members, so it requires a
  // live full-access/default thread that is neither fenced by a link nor bound to a read-only spec.
  secret_set: McpToolAccess.readsAsLiveCaller((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.requireMcpCapability("vault");
      const thread = yield* McpInvocationContext.requireThreadScope(scope, "secret_set");
      const caller = yield* loadCaller();
      const specRole = caller.scope.thread?.specRole;
      const runtimeModeCeiling = caller.scope.runtimeModeCeiling;
      const allowed =
        caller.scope.client === undefined &&
        fencingLinkOrigin(caller) === undefined &&
        (specRole === undefined || !SpecService.isReadOnlyRole(specRole)) &&
        caller.limits.runtimeMode === "full-access" &&
        (runtimeModeCeiling === undefined || runtimeModeCeiling === "full-access") &&
        caller.limits.interactionMode === "default";
      if ((input.value === undefined) === (input.secretRef === undefined)) {
        return yield* new VaultError({
          reason: "invalid",
          message: "Provide either `value` or `secretRef`, not both.",
        });
      }
      if (input.value !== undefined && input.value.length === 0) {
        return yield* new VaultError({
          reason: "invalid",
          message: "Secret value cannot be empty.",
        });
      }
      const secretRequests = yield* SecretRequests.SecretRequests;
      const resolveValue: Effect.Effect<string, VaultError> =
        input.value !== undefined
          ? Effect.succeed(input.value)
          : caller.caller?.projectId === undefined
            ? Effect.fail(
                new VaultError({
                  reason: "invalid",
                  message: "A `secretRef` can only be used from the thread that asked for it.",
                }),
              )
            : Effect.suspend(() =>
                secretRequests
                  .consume({ ref: input.secretRef!, projectId: caller.caller!.projectId })
                  .pipe(
                    Effect.mapError(
                      (error) => new VaultError({ reason: "invalid", message: error.message }),
                    ),
                  ),
              );
      const vault = yield* VaultService.VaultService;
      return yield* vault.writeForAgent(
        {
          name: input.name,
          ...(input.description === undefined ? {} : { description: input.description }),
          ...(input.expiresIn === undefined ? {} : { expiresIn: input.expiresIn }),
          ...(input.overwrite === undefined ? {} : { overwrite: input.overwrite }),
        },
        resolveValue,
        {
          threadId: thread.thread.threadId,
          providerInstanceId: thread.thread.providerInstanceId,
        },
        allowed,
      );
    }),
  ),
});
