// oxlint-disable-next-line effecttsgo/node-builtin-import -- Pure synchronous hashing keeps delivery records small without a runtime dependency.
import * as NodeCrypto from "node:crypto";
import type { OrchestrationV2ProviderThread } from "@t3tools/contracts/orchestrationV2";
import {
  t3PendingOrchestrationInstructions,
  t3PromptWithOrchestrationInstructions,
  type T3PromptInstructionState,
  type T3SidekickLeadState,
} from "@t3tools/provider-core/server/orchestrationInstructions";

import { CURSOR_QUESTION_INSTRUCTIONS } from "./questions.ts";

const CURSOR_BACKGROUND_WAIT_INSTRUCTIONS =
  'To wait for a background shell you started (tests, a build), call `t3_background_wait` with `taskIds: ["<shellId or pid>"]` (as strings) before you end your turn. It returns at once, and Par3 wakes you when the shell exits. If it ends only after the user acts, such as approving a sign-in link you sent, also pass `needsUserAction: true`. Do not mark work you leave running, or PRs.';

/** The optional T3 tools a turn with T3's MCP server can use. */
export interface ToolAccess {
  readonly device: boolean;
  readonly browser: boolean;
}

/** What a prompt told the conversation, for `confirm` once Cursor kept that prompt. */
export interface DeliveredPrompt {
  readonly digest: string | undefined;
  readonly sidekick: T3SidekickLeadState | null;
}

const instructionState = (
  access: ToolAccess | undefined,
  sidekick: T3SidekickLeadState | null,
): T3PromptInstructionState => ({
  hasT3Mcp: access !== undefined,
  hasDeviceTools: access?.device === true,
  hasBrowserTools: access?.browser === true,
  hasProviderInstructions: access !== undefined,
  sidekick,
});

const INSTRUCTION_OPTIONS = {
  // Cursor's own subagents block the turn, hold steers and restart when a run reconnects.
  nativeSubagents: false,
  providerInstructions: `${CURSOR_BACKGROUND_WAIT_INSTRUCTIONS}\n\n${CURSOR_QUESTION_INSTRUCTIONS}`,
};

// A saved digest names the sections delivered. One from older wording matches no variant, so the
// whole block is sent again.
const VARIANTS = [false, true].flatMap((device) =>
  [false, true].map((browser) => ({
    device,
    browser,
    digest: NodeCrypto.createHash("sha256")
      .update(
        t3PendingOrchestrationInstructions(
          instructionState({ device, browser }, null),
          undefined,
          INSTRUCTION_OPTIONS,
        ),
      )
      .digest("base64url"),
  })),
);

/**
 * What one session's conversation was told since it started or was last compacted. T3's
 * instructions are saved on the provider thread, so a later session neither repeats them nor
 * assumes a compacted conversation still has them. Runtime notes and the sidekick playbook last for
 * this session only.
 */
export class CursorDeliveredInstructions {
  private agent: string | undefined;
  private instructions: string | undefined;
  /** The sidekick this session's prompts told the conversation about. */
  private sidekick: T3SidekickLeadState | null = null;
  /** Runtime notes this session delivered. */
  runtime: string | undefined;

  /** Reads the saved record once per conversation; after that this session's own record counts. */
  restore(agent: string, providerThread: OrchestrationV2ProviderThread) {
    if (this.agent === agent) return;
    const saved = providerThread.nativeMetadata?.deliveredInstructions;
    this.agent = agent;
    this.instructions = saved?.nativeThreadId === agent ? saved.instructions : undefined;
    this.sidekick = null;
    this.runtime = undefined;
  }

  /**
   * Adds the instructions the conversation lacks. `access` is absent on a turn without T3's MCP.
   * Pass `added` to `confirm` once Cursor kept the prompt.
   */
  prepare(
    prompt: string,
    access: ToolAccess | undefined,
    sidekick: T3SidekickLeadState | null,
  ): { readonly text: string; readonly added: DeliveredPrompt | undefined } {
    const delivered = VARIANTS.find(({ digest }) => digest === this.instructions);
    const text = t3PromptWithOrchestrationInstructions({
      prompt,
      state: instructionState(access, sidekick),
      previousState:
        delivered === undefined && this.sidekick === null
          ? undefined
          : instructionState(delivered, this.sidekick),
      ...INSTRUCTION_OPTIONS,
    });
    if (text === prompt) return { text, added: undefined };
    // The conversation keeps a section it was sent, also while that tool is off.
    const held =
      access === undefined
        ? delivered
        : VARIANTS.find(
            ({ device, browser }) =>
              device === (access.device || delivered?.device === true) &&
              browser === (access.browser || delivered?.browser === true),
          );
    return {
      text,
      added: { digest: held?.digest, sidekick: access === undefined ? null : sidekick },
    };
  }

  /**
   * Every instruction, for a run that carries them in Cursor's request context in place of
   * `prepare`. Forgets what earlier prompts delivered, so `prepare` sends them all if that
   * context stops carrying them. The question tool stays when team policy blocks T3's MCP.
   * A captain has no question tool and gets no instructions here.
   */
  durable(access: ToolAccess | undefined, sidekick: T3SidekickLeadState | null, captain = false) {
    this.instructions = undefined;
    this.sidekick = null;
    if (captain) return undefined;
    return access === undefined
      ? CURSOR_QUESTION_INSTRUCTIONS
      : t3PendingOrchestrationInstructions(
          instructionState(access, sidekick),
          undefined,
          INSTRUCTION_OPTIONS,
        );
  }

  confirm(added: DeliveredPrompt) {
    this.instructions = added.digest;
    this.sidekick = added.sidekick;
  }

  /** The conversation lost its instructions, so the next prompt carries them all again. */
  forget(agent: string) {
    this.agent = agent;
    this.instructions = undefined;
    this.sidekick = null;
    this.runtime = undefined;
  }

  /** Puts this session's record on a snapshot, which may have been read before the record changed. */
  save(providerThread: OrchestrationV2ProviderThread): OrchestrationV2ProviderThread {
    const agent = providerThread.nativeThreadRef?.nativeId;
    if (agent == null || agent !== this.agent) return providerThread;
    const { deliveredInstructions: saved, ...nativeMetadata } = providerThread.nativeMetadata ?? {};
    if (this.instructions === undefined) {
      return saved === undefined ? providerThread : { ...providerThread, nativeMetadata };
    }
    return {
      ...providerThread,
      nativeMetadata: {
        ...nativeMetadata,
        deliveredInstructions: { nativeThreadId: agent, instructions: this.instructions },
      },
    };
  }
}
