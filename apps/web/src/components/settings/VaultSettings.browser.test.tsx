import { RegistryProvider } from "@effect/atom-react";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { VaultListResult, VaultMutation } from "@t3tools/contracts/vault";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import "~/index.css";

const ENV_ID = EnvironmentId.make("env:vault-browser-test");
const FIXED_UPDATED = "2026-12-01T12:00:00.000Z";
const FIXED_EXPIRES = "2099-06-15T12:00:00.000Z";

const state = vi.hoisted(() => ({
  vaultData: null as VaultListResult | null,
  mutations: [] as Array<VaultMutation>,
}));

vi.mock(import("../../state/environments"), async (original) => ({
  ...(await original()),
  useEnvironments: (() => ({
    environments: [
      {
        environmentId: ENV_ID,
        label: "Workstation",
        connection: { phase: "connected" },
        serverConfig: {
          environment: {
            capabilities: { vault: true },
          },
        },
      },
    ],
  })) as never,
}));

vi.mock(import("../../state/sync"), async (original) => ({
  ...(await original()),
  useSyncViews: (() => []) as never,
}));

vi.mock(import("../../state/server"), async (original) => {
  const actual = await original();
  const { Atom } = await import("effect/reactivity");
  const listAtom = Atom.make(() => ({
    _tag: "Success" as const,
    value: state.vaultData,
    waiting: false,
  }));
  const allowed = Atom.make(true);
  return {
    ...actual,
    serverEnvironment: {
      ...actual.serverEnvironment,
      vaultList: (() => listAtom) as never,
      vaultMutate: {
        ...actual.serverEnvironment.vaultMutate,
        permissionAtom: () => allowed,
      },
      vaultWrapKeyFor: {
        ...actual.serverEnvironment.vaultWrapKeyFor,
        permissionAtom: () => allowed,
      },
    },
  };
});

vi.mock(import("../../state/use-atom-command"), async (original) => ({
  ...(await original()),
  useAtomCommand: (() => async (args: { readonly input: VaultMutation }) => {
    state.mutations.push(args.input);
    return { _tag: "Success" as const, value: state.vaultData };
  }) as never,
}));

import { VaultSettings } from "./VaultSettings";

const baseVaultData = (): VaultListResult => ({
  status: {
    member: true,
    vaultFingerprint: "abcd-1234-ef56-7890",
    recipient: {
      environmentId: ENV_ID,
      publicKey: "pub",
      signingPublicKey: "sign",
      signature: "sig",
      fingerprint: "1111-2222-3333-4444",
    },
  },
  entries: [
    {
      name: "TEMP_API_KEY",
      description: "Staging token",
      agentReadable: false,
      updatedAt: FIXED_UPDATED,
      expiresAt: FIXED_EXPIRES,
    },
  ],
  audit: [
    {
      name: "TEMP_API_KEY",
      at: FIXED_UPDATED,
      outcome: "written",
    },
    {
      name: "PROD_KEY",
      at: "2026-12-01T11:59:00.000Z",
      outcome: "write-denied",
    },
  ],
});

it("renders expiry and agent activity, and submits expiry duration when adding a secret", async () => {
  state.vaultData = baseVaultData();
  state.mutations = [];

  await using screen = await render(
    <RegistryProvider>
      <VaultSettings />
    </RegistryProvider>,
  );

  await expect.element(screen.getByText("TEMP_API_KEY").first()).toBeVisible();
  await expect.element(screen.getByText(/Expires .*2099/)).toBeVisible();
  await expect.element(screen.getByText("Recent agent activity")).toBeVisible();
  await expect.element(screen.getByText("written")).toBeVisible();
  await expect.element(screen.getByText("write-denied")).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "Add secret" }));
  await userEvent.fill(screen.getByPlaceholder("OPENAI_API_KEY"), "SHORT_TOKEN");
  await userEvent.fill(screen.getByLabelText("Value"), "super-secret-123");

  await userEvent.click(screen.getByRole("combobox", { name: "Secret expiration" }));
  await userEvent.click(page.getByRole("option", { name: "Expires after…" }));

  const amount = screen.getByRole("spinbutton", { name: "Expiry amount" });
  await userEvent.clear(amount);
  await userEvent.fill(amount, "2");

  await userEvent.click(screen.getByRole("combobox", { name: "Expiry unit" }));
  await userEvent.click(page.getByRole("option", { name: "Weeks" }));

  await userEvent.click(screen.getByRole("button", { name: "Save secret" }));

  expect(state.mutations).toEqual([
    {
      _tag: "set",
      name: "SHORT_TOKEN",
      description: "",
      value: "super-secret-123",
      expiresIn: { value: 2, unit: "weeks" },
    },
  ]);
});

it("clears expiry when editing an expiring secret to No expiry", async () => {
  state.vaultData = baseVaultData();
  state.mutations = [];

  await using screen = await render(
    <RegistryProvider>
      <VaultSettings />
    </RegistryProvider>,
  );

  await userEvent.click(screen.getByRole("button", { name: "TEMP_API_KEY options" }));
  await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));

  await userEvent.click(screen.getByRole("combobox", { name: "Secret expiration" }));
  await userEvent.click(page.getByRole("option", { name: "No expiry" }));
  await userEvent.click(screen.getByRole("button", { name: "Save secret" }));

  expect(state.mutations).toEqual([
    {
      _tag: "set",
      name: "TEMP_API_KEY",
      description: "Staging token",
      expiresIn: null,
    },
  ]);
});
