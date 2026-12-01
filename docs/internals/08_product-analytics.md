# Product analytics

The server owns analytics delivery, consent, and identity for every connected client. Clients never
load an analytics browser SDK, and visiting hosted web without an authenticated connection does not
count as product use.

## Identity

- **`distinct_id` is the install id.** Both are the hash of a random id persisted in the state
  directory. Events carry it under both names because older builds derived `distinct_id` from the
  Codex or Claude sign-in files, so the ingest side counts installs by `installId`.
- **Identity never comes from a provider.** Do not read a provider's sign-in files or derive an id
  or owner from a user's OpenAI, Claude, or other provider account, even hashed: users did not sign
  in to those to be identified by T3 Code.
- **Resolve owners at query time.** `install.owner_observed` links installs to owners (Connect
  account, client device). Two Connect accounts are never merged as one person.
- **Hash everywhere with [one helper](../../packages/shared/src/telemetryId.ts).** Clients and
  servers hash with the same SHA-256 helper so IDs correlate; the server accepts only hashes from
  clients.

## Attribution boundaries

- Client dimensions (`surface`, etc.) belong to the event's WebSocket connection, never a
  server-global "current client". Keep client and server dimensions separate, and leave missing
  client metadata unknown rather than backfilling from server properties.
- Active-use reports count `client.turn.requested` (deduplicated by command ID), not connections
  (T3 Connect sessions renew hourly).

## Collection boundary and delivery

- Payloads stay strictly to product metadata, closed contract enums, and normalized measurements:
  never attach prompts, file paths, credentials, raw provider payloads, device names, conversation
  IDs, or user-named provider instance IDs. Models in the bundled manifest or a vendor's own
  model list report their catalog slug, with aliases and routed IDs mapped to it. Any other model
  ID can name a user, a deployment, or a local file, so it reports only `custom:<driver>`.
- The sole exception is opt-in `agent.feedback`, which
  [`FeedbackService`](../../apps/server/src/feedback/FeedbackService.ts) scrubs of paths, private
  values, and secret-shaped strings, and only attaches bounded conversation traces when the user
  explicitly previews and sends them. Each report is sent under its own id without `installId` or
  host properties, in a request of its own, so it links to no install or other report; reports sent
  without a preview carry only their categories and the closed code of the tool failure they
  follow. With no install to count, the machine dedupes instead: it sends one such report per
  subject and code a day and keeps repeats local, so a day's reports of a problem count machines.
- A declared tool failure reaches the MCP result as its message alone. Its code is only known where
  the handler fails, so [`ToolFailures.ts`](../../apps/server/src/mcp/ToolFailures.ts) carries it
  to `mcp.tool.invoked` and to feedback; reading it from the result reports `unknown`.
- Delivery ([`AnalyticsService.ts`](../../apps/server/src/telemetry/AnalyticsService.ts)) sends
  batches straight to Par3's own PostHog project (`https://us.i.posthog.com` by default). Upstream
  routes events through T3 Code's `ingest.t3.codes` endpoint instead; keep Par3's default host when
  merging, or Par3 usage lands on T3 Code's infrastructure. `T3CODE_TELEMETRY_KEY` and
  `T3CODE_TELEMETRY_HOST` override the defaults; the older `T3CODE_POSTHOG_*` names still work. Delivery attaches a UUID per event,
  backs off on failure, and drops batches after bounded retries so a stuck batch cannot loop
  forever.
- Telemetry and relay tracing stay off until the user opts in (`ServerSettings.telemetryEnabled`).
  [`TelemetryConsent.ts`](../../apps/server/src/telemetry/TelemetryConsent.ts) owns the server's
  decision for analytics, relay tracing, and the `relayTracingAllowed` that clients follow, so the
  three cannot drift. A managed policy that denies telemetry and `DO_NOT_TRACK` override
  everything; an explicit `T3CODE_TELEMETRY_ENABLED` overrides the setting; CI runners
  (`isCiEnvironment` in [`otelEnvironment.ts`](../../packages/shared/src/otelEnvironment.ts)) stay
  off unless it is `true`. Dev-runner servers set it to `false`, so a seeded settings file cannot
  send from a dev run.
