# FAQ

## What do I pay for?

Par3 is free. Use your existing Claude Code subscription or another [provider account](./install.md#providers). Parity Connect includes [three host machines](./remote-access.md#machine-limit). A phone or browser controls a host and doesn't count toward this limit.

## Can I add a bunch of accounts for one provider?

Add separate work and personal accounts for [Codex](./providers-codex.md#use-multiple-accounts) or [Claude](./providers-claude.md#multiple-accounts-and-presets). Par3 can [show pooled limits](./usage.md#connect-a-cliproxyapi-hub) but won't rotate accounts for you. Check your provider's terms.

## Can I use local models or an API key?

See [Claude routers](./providers-claude.md#openrouter-and-local-routers) and [text generation](./text-generation.md) for titles and summaries. Chat requires a configured agent.

## Where does my code go?

Your host runs the agent, which sends context to its provider. [Parity Connect](./remote-access.md) routes remote sessions through a Cloudflare tunnel when a direct route isn't available. Check [telemetry and mobile diagnostics](./telemetry.md) separately.

## Why is my provider missing?

Check the CLI and sign-in on the host. Set its [Command](./install.md#providers) if the server uses a different `PATH`. For connection failures check [environment diagnostics](./t3-connect-troubleshooting.md).

## Open source licenses

Open **Settings → About → Legal → Open source licenses → View licenses** or **Settings → About Par3 → Open source licenses** on mobile. The [MIT license](https://github.com/Pho3niX90/par3/blob/main/LICENSE) covers source code. Public forks need [their own branding](https://github.com/Pho3niX90/par3/blob/main/TRADEMARK.md).
