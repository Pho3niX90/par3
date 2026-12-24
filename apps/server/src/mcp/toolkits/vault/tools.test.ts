import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { EnvironmentId, ProjectId, SecretRef, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { SecretRequestError } from "@t3tools/contracts/secretRequest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as Tool from "effect/ai/Tool";

import * as ServerSecretStore from "../../../auth/ServerSecretStore.ts";
import * as ServerConfig from "../../../config.ts";
import * as ServerEnvironment from "../../../environment/ServerEnvironment.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as SqlitePersistence from "../../../persistence/Sqlite.ts";
import * as ManagedPolicy from "../../../policy/ManagedPolicy.ts";
import * as SecretRequests from "../../../secrets/SecretRequests.ts";
import * as ServerSettingsModule from "../../../serverSettings.ts";
import * as VaultService from "../../../vault/VaultService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { liveThreadShell } from "../../McpToolAccess.testkit.ts";
import * as VaultHandlers from "./handlers.ts";
import { VaultToolkit } from "./tools.ts";

const environmentId = EnvironmentId.make("env:vault-mcp-test");
const threadId = ThreadId.make("thread:vault-mcp-test");
const projectId = ProjectId.make("project:vault-mcp-test");

const makeVaultMcpLayer = (options?: {
  readonly shell?: OrchestrationV2ThreadShell;
  readonly specRole?: "requirements" | "implementation" | "test";
  readonly runtimeModeCeiling?: "approval-required" | "auto-accept-edits" | "auto" | "full-access";
  readonly consumeSecret?: SecretRequests.SecretRequests["Service"]["consume"];
}) => {
  const shell: OrchestrationV2ThreadShell = options?.shell ?? {
    ...liveThreadShell(threadId, { runtimeMode: "full-access", interactionMode: "default" }),
    projectId,
  };
  const baseServices = VaultService.layer.pipe(
    Layer.provideMerge(ServerSettingsModule.layer),
    Layer.provideMerge(ServerSecretStore.layer),
    Layer.provideMerge(
      Layer.mock(ServerEnvironment.ServerEnvironment)({
        getEnvironmentId: Effect.succeed(environmentId),
      }),
    ),
    Layer.provideMerge(Layer.fresh(SqlitePersistence.layerMemory)),
    Layer.provideMerge(
      Layer.fresh(ServerConfig.layerTest(process.cwd(), { prefix: "t3-vault-mcp-test-" })),
    ),
    Layer.provideMerge(ManagedPolicy.layerTest()),
    Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  );
  const mcpDeps = Layer.mergeAll(
    baseServices,
    Layer.succeed(McpInvocationContext.McpInvocationContext, {
      environmentId,
      requestNamespace: "provider:vault-mcp",
      thread: {
        threadId,
        providerSessionId: "provider:vault-mcp",
        providerInstanceId: ProviderInstanceId.make("codex"),
        ...(options?.specRole === undefined ? {} : { specRole: options.specRole }),
      },
      client: undefined,
      capabilities: new Set(["vault" as const]),
      issuedAt: 0,
      ...(options?.runtimeModeCeiling === undefined
        ? {}
        : { runtimeModeCeiling: options.runtimeModeCeiling }),
    }),
    Layer.mock(ThreadManagement.ThreadManagementService)({
      getThreadShell: (id) => Effect.succeed(id === threadId ? shell : null),
    }),
    Layer.mock(SecretRequests.SecretRequests)(
      options?.consumeSecret === undefined ? {} : { consume: options.consumeSecret },
    ),
  );
  return McpToolAccess.HandlersLayer.layer(VaultHandlers.layer).pipe(Layer.provideMerge(mcpDeps));
};

it("advertises an object root for the parameterless vault list tool", () => {
  expect(Tool.getJsonSchema(VaultToolkit.tools.vault_list)).toMatchObject({ type: "object" });
});

it("advertises secret_set parameters including value, secretRef, expiresIn, and overwrite", () => {
  const schema = Tool.getJsonSchema(VaultToolkit.tools.secret_set);
  expect(schema).toMatchObject({
    type: "object",
    required: ["name"],
  });
  const properties = (schema as { properties?: Record<string, unknown> }).properties ?? {};
  expect(Object.keys(properties)).toEqual(
    expect.arrayContaining(["name", "value", "secretRef", "description", "expiresIn", "overwrite"]),
  );
  // Agents must never be offered an agentReadable parameter on secret_set.
  expect(properties).not.toHaveProperty("agentReadable");
});

it.effect(
  "secret_set stores credentials with value or secretRef and supports expiry and overwrite",
  () =>
    Effect.gen(function* () {
      let consumed = 0;
      const ref = SecretRef.make("secret-ref:0123456789abcdef0123456789abcdef");
      const layer = makeVaultMcpLayer({
        consumeSecret: ({ ref: incoming, projectId: incomingProject }) => {
          if (incoming === ref && incomingProject === projectId) {
            consumed += 1;
            return Effect.succeed("from-secret-ref");
          }
          return Effect.fail(new SecretRequestError({ reason: "invalid_ref" }));
        },
      });
      yield* Effect.gen(function* () {
        const vault = yield* VaultService.VaultService;
        const toolkit = yield* VaultToolkit;
        const call = <Name extends keyof typeof VaultToolkit.tools>(
          name: Name,
          params: Parameters<typeof toolkit.handle<Name>>[1],
        ) =>
          toolkit.handle(name, params).pipe(
            Stream.unwrap,
            Stream.runCollect,
            Effect.map((items) => items.at(-1)!),
          );

        yield* vault.mutate({ _tag: "create" });

        const stored = yield* call("secret_set", {
          name: "DEPLOY_TOKEN",
          value: "tok-123",
          description: "Deploy token",
          expiresIn: { value: 2, unit: "weeks" },
        });
        expect(stored.isFailure).toBe(false);
        expect(stored.result).toMatchObject({
          created: true,
          entry: {
            name: "DEPLOY_TOKEN",
            agentReadable: true,
            expiresAt: expect.any(String),
          },
        });
        expect(JSON.stringify(stored.result)).not.toContain("tok-123");

        // Refuses overwrite without overwrite: true and does not burn secretRef.
        const conflict = yield* call("secret_set", {
          name: "DEPLOY_TOKEN",
          secretRef: ref,
        });
        expect(conflict.isFailure).toBe(true);
        expect(consumed).toBe(0);

        // Overwrites with secretRef and removes expiry via expiresIn: null.
        const replaced = yield* call("secret_set", {
          name: "DEPLOY_TOKEN",
          secretRef: ref,
          overwrite: true,
          expiresIn: null,
        });
        expect(replaced.isFailure).toBe(false);
        expect(consumed).toBe(1);
        expect(replaced.result).toMatchObject({
          created: false,
          entry: { name: "DEPLOY_TOKEN", agentReadable: true },
        });
        expect(replaced.result).not.toMatchObject({
          entry: { expiresAt: expect.any(String) },
        });

        const fetched = yield* call("secret_get", { name: "DEPLOY_TOKEN" });
        expect(fetched.isFailure).toBe(false);
        expect(fetched.result).toEqual({ name: "DEPLOY_TOKEN", value: "from-secret-ref" });
      }).pipe(Effect.provide(layer));
    }),
);

it.effect("secret_set refuses non-full-access threads without consuming secretRef", () =>
  Effect.gen(function* () {
    let consumed = 0;
    const ref = SecretRef.make("secret-ref:fedcba9876543210fedcba9876543210");
    const layer = makeVaultMcpLayer({
      shell: {
        ...liveThreadShell(threadId, {
          runtimeMode: "approval-required",
          interactionMode: "default",
        }),
        projectId,
      },
      consumeSecret: () => {
        consumed += 1;
        return Effect.succeed("should-not-consume");
      },
    });
    yield* Effect.gen(function* () {
      const vault = yield* VaultService.VaultService;
      const toolkit = yield* VaultToolkit;
      yield* vault.mutate({ _tag: "create" });

      const denied = yield* toolkit
        .handle("secret_set", {
          name: "BLOCKED_KEY",
          secretRef: ref,
        })
        .pipe(
          Stream.unwrap,
          Stream.runCollect,
          Effect.map((items) => items.at(-1)!),
        );
      expect(denied.isFailure).toBe(true);
      expect(consumed).toBe(0);
      const { audit, entries } = yield* vault.list;
      expect(entries).toHaveLength(0);
      expect(audit.map((entry) => entry.outcome)).toEqual(["write-denied"]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("secret_set rejects both or neither of value and secretRef", () =>
  Effect.gen(function* () {
    const ref = SecretRef.make("secret-ref:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    const layer = makeVaultMcpLayer();
    yield* Effect.gen(function* () {
      const vault = yield* VaultService.VaultService;
      const toolkit = yield* VaultToolkit;
      yield* vault.mutate({ _tag: "create" });

      const neither = yield* toolkit.handle("secret_set", { name: "BAD_KEY" }).pipe(
        Stream.unwrap,
        Stream.runCollect,
        Effect.map((items) => items.at(-1)!),
      );
      expect(neither.isFailure).toBe(true);

      const both = yield* toolkit
        .handle("secret_set", {
          name: "BAD_KEY",
          value: "v",
          secretRef: ref,
        })
        .pipe(
          Stream.unwrap,
          Stream.runCollect,
          Effect.map((items) => items.at(-1)!),
        );
      expect(both.isFailure).toBe(true);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect(
  "secret_set refuses a full-access thread when managed runtimeModeCeiling is below full-access",
  () =>
    Effect.gen(function* () {
      const layer = makeVaultMcpLayer({ runtimeModeCeiling: "auto" });
      yield* Effect.gen(function* () {
        const vault = yield* VaultService.VaultService;
        const toolkit = yield* VaultToolkit;
        yield* vault.mutate({ _tag: "create" });

        const denied = yield* toolkit
          .handle("secret_set", {
            name: "CAPPED_KEY",
            value: "should-not-write",
          })
          .pipe(
            Stream.unwrap,
            Stream.runCollect,
            Effect.map((items) => items.at(-1)!),
          );
        expect(denied.isFailure).toBe(true);
        const { audit, entries } = yield* vault.list;
        expect(entries).toHaveLength(0);
        expect(audit.map((entry) => entry.outcome)).toEqual(["write-denied"]);
      }).pipe(Effect.provide(layer));
    }),
);
