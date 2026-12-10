# Par3

Par3 is an "agent harness control surface" for teams. It lets you control the coding agents on your machines from a desktop app, a web app and a mobile app.

Works with your subscriptions on Claude Code, Codex, Cursor, GitHub Copilot, Grok Build, OpenCode, Google Antigravity, Kiro, Pi, Muse Code, fx, and any [ACP](./docs/user/providers-acp.md) agent. If they're set up on your computer, Par3 can control them.

## Why Par3 exists

Par3 is a fork of [T3 Code](https://github.com/pingdotgg/t3code), an excellent open-source project by T3 Tools. T3 Code is led directly by Theo, and its product decisions are his to make. That is a fair way to run a project, but some of those decisions don't fit how enterprise teams work.

The clearest example is plan mode. T3 Code removed it, while most engineers we work with, especially in enterprise, want to see and approve a plan before an agent touches their code. Par3 keeps plan mode as a first-class setting and makes product decisions around what enterprise teams need: reviewable plans, explicit permissions, and clear visibility into what agents do.

Two features build on that. [Spec mode](docs/user/spec-mode.md) puts a requirements document that a person approves between a request and the code, and the server refuses implementation until it is approved. [Sidekick](docs/user/composer.md#sidekick) pairs a thread's model with a cheaper one: the lead plans and reviews while the sidekick does most of the work. Sidekick follows the approach of Cognition's [Devin Fusion](https://cognition.com/blog/fusion-in-devin-cli).

We still merge T3 Code's improvements regularly and are grateful for the work behind it. T3 Code's source code is MIT licensed, and so is Par3 (see [Trademarks and forks](#trademarks-and-forks)).

## Installation

> [!WARNING]
> Par3 currently supports Codex, Claude, Cursor, GitHub Copilot, Grok Build, OpenCode, Antigravity, and fx. Install and authenticate at least one provider before use:
>
> - Codex: install [Codex CLI](https://developers.openai.com/codex/cli) and run `codex login`
> - Claude: install [Claude Code](https://claude.com/product/claude-code) and run `claude auth login`
> - Cursor: install [Cursor CLI](https://cursor.com/cli) and run `agent login`
> - GitHub Copilot: install [GitHub Copilot CLI](https://github.com/github/copilot-cli) and run `copilot login`
> - Grok Build: install [Grok Build CLI](https://x.ai/cli) and run `grok login`
> - OpenCode: install [OpenCode](https://opencode.ai) and run `opencode auth login`
> - Antigravity: enable it in Settings, then use **Install Antigravity** and **Sign in with Google**. No CLI is required.
> - fx: install [fx](https://fx.sh) and run `fx login` on the machine running the Par3 server ([setup guide](./docs/user/providers-fx.md))
>
> [Provider setup](./docs/user/install.md#providers) has the steps for each agent, including Kiro, Pi, Muse Code, and ACP agents.

If you haven't added the Extras bucket, run `scoop bucket add extras` before installing with Scoop.

### Command line

```bash
curl -fsSL https://par3.paritylabs.co.za/install.sh | sh
```

On Windows, in PowerShell:

```powershell
irm https://par3.paritylabs.co.za/install.ps1 | iex
```

Then run `par3` to start the server and open the local web app. `par3 service install` keeps it running in the background, `par3 update` moves to a newer release, and `par3 --help` has the full reference.

To try it once without installing, run `npx par3-cli@latest`. It offers to install the `par3` command for you.

### Desktop app

Install the latest version of the desktop app from [GitHub Releases](https://github.com/Pho3niX90/par3/releases).

#### Debian, Ubuntu (`.deb`)

Download the `.deb` from [GitHub Releases](https://github.com/Pho3niX90/par3/releases), then:

```bash
sudo apt install ./Par3-*.deb
```

### Phone

Get the [Android app](https://play.google.com/store/apps/details?id=com.paritylabs.par3) from Google Play, then follow [remote access](./docs/user/remote-access.md) to connect it to your computer. There is no iPhone or iPad app in the App Store yet.

## Some notes

We are very very early in this project. Expect bugs.

We are (mostly) not accepting contributions yet. Small fixes may be considered. Big features will not be.

[Provider setup](./docs/user/install.md#providers) has the steps for each agent. [Install Par3](./docs/user/install.md) covers nightly builds, AppImage, WSL, and NixOS.

## Documentation

Full docs live in [docs/](./docs/README.md). There's no docs site yet.

- [FAQ](./docs/user/faq.md)
- [Install and first run](./docs/user/install.md)
- [Permission modes](./docs/user/permission-modes.md)
- [Keyboard shortcuts](./docs/user/keybindings.md)
- [Project settings](./docs/user/project-settings.md)
- [Appearance preferences](./docs/user/appearance.md)
- [Remote access from a phone or another machine](./docs/user/remote-access.md)
- [Connect Claude Code, Codex, ChatGPT and other agents over MCP](./docs/user/outside-agents.md)
- [Keeping app and server in sync](./docs/user/updating.md)
- [Source control integrations](./docs/user/source-control.md)
- Multiple accounts: [Codex](./docs/user/providers-codex.md) · [Claude](./docs/user/providers-claude.md)
- [Run Par3 as a background service](./docs/user/background-service.md)

Building from source? Follow the [development runbook](./docs/operations/00_development.md#first-checkout). The [architecture overview](./docs/internals/01_architecture.md) explains how it works.

## If you REALLY want to contribute still.... read this first

### Install `vp`

Par3 uses Vite+ so you'll need to install the global `vp` command-line tool.

#### macOS / Linux

```bash
curl -fsSL https://vite.plus | bash
```

#### Windows

```bash
irm https://vite.plus/ps1 | iex
```

Checkout their getting started guide for more information: https://viteplus.dev/guide/

### Install dependencies

```bash
vp i
```

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) before you report a bug or open a pull request.
- Put feature requests in [Ideas](https://github.com/pingdotgg/t3code/discussions/categories/ideas).
- Build from source with the [development runbook](./docs/operations/00_development.md#first-checkout). The [architecture overview](./docs/internals/01_architecture.md) explains how it works.
- Get help in [Discord](https://discord.gg/jn4EGJjrvv).

## License

The source code in this repository is licensed under the [MIT License](./LICENSE).

## Trademarks and forks

The MIT license applies **only to the source code**. It does not grant any rights to T3 Tools, Inc.'s trademarks, branding, or trade dress, including the **T3 Code** name, wordmark, logos, and application icons.

If you fork, redistribute, or build on T3 Code's source code:

- **Use your own branding.** Replace the T3 Code name, wordmark, logos, and application icons in any public fork, redistributed build, website, package, or app store listing.
- **Be explicitly clear that your project is unofficial.** Do not use the T3 Code name, wordmark, logo, or branding in your own projects without making it unmistakably clear that your project is unofficial and not affiliated with or endorsed by T3 Tools, Inc.

Using our name, wordmark, logo, or branding in a way that suggests official status or affiliation is trademark infringement and unlawful. **Any project indicating or implying that it is an official version of T3 Code when it is not will be pursued to the full extent of the law.**

See [TRADEMARK.md](./TRADEMARK.md) for the full trademark and branding policy.
