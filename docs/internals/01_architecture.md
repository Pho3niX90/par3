# Architecture

Run work on the environment that owns it, even when desktop bundles a local server.
Never redirect a settings write to another host. **All environments** edits currently
connected hosts once. Client preferences stay local.

## Durable intent and side effects

- Acknowledgement means [intent committed](../../apps/server/src/orchestration-v2/EventSink.ts).
  Commit events, projections, receipts and outbox together. Notify after commit.
  Keep I/O outside decisions except short local checks needed to accept a command.
- [Workers](../../apps/server/src/orchestration-v2/EffectWorker.ts) preserve per-thread ordering
  across lanes. A hung provider must not block Stop or cleanup. Retire lost-process effects on restart.
- The bounded log cannot rebuild projections. Preserve them and keep old events decodable across upgrades.
  [Step retention](../../apps/server/src/orchestration-v2/StepRetention.ts) can remove steps and
  execution nodes silently. Persist lasting output in messages, attachments or `inline_work_output`.

## Turn completion and checkpoints

Provider duration and activity end with the provider turn. Until its checkpoint commits,
readers show capture pending and commands wait behind it. Keep checkpoints off the user's branch.
Reject unsupported conversation rollback before touching files. Only the server decides settlement.

## Desktop process isolation

Isolate potentially blocking native calls in workers or children with deadlines.
Load native modules dynamically in Electron main. Only launch-critical work belongs before the first window.

## Par3 extensions

- **Sidekick routing (`sidekickModelSelection`).** A `delegate_task` whose `target` is omitted runs
  on the thread's configured sidekick with its options; `{}` or a partial `target` still inherits
  from the lead so callers can opt out. An unusable sidekick fails explicitly instead of falling
  back silently. Only sidekick tasks receive the sidekick preamble in the child message; the
  command's `task` stays the raw brief for titles and timeline previews. Delegated children never
  inherit a sidekick.
- **Shared MCP servers ([`McpGateway.ts`](../../apps/server/src/mcpGateway/McpGateway.ts)).**
  Third-party MCP servers configured under Settings → Integrations reach agents through the same
  `/mcp` endpoint via two fixed tools (`mcp_servers` and `mcp_call`) rather than dynamic top-level
  tools. `McpGateway` enforces each server's tool policy, timeout, and the read-only ceiling
  (read-only clients and plan-mode threads may call only tools marked `readOnlyHint`). Thread
  credentials carry the `mcp-gateway` capability; outside OAuth clients do not.
- **Thread link scheme.** Agents reference threads via `<par3-thread://v2/<environmentId>/<threadId>>`
  (outside OAuth clients get `https://app.paritylabs.co.za/threads/<environmentId>/<threadId>` on
  `T3CODE_HOSTED_APP_URL`). Readers also accept the former `t3-thread://` scheme.
