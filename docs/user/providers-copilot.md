# GitHub Copilot

Run the [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli) on your Par3 server with your Copilot plan. It works with GitHub.com, GitHub Enterprise Cloud with data residency (`*.ghe.com`), and GitHub Enterprise Server. GitHub Copilot is on by default, and once the CLI is found and signed in it leads the provider list, so new threads use it unless a project or thread picks another provider.

## Set up GitHub Copilot

1. Install the CLI on the server machine: `npm install -g @github/copilot`.
2. Open **Settings → Providers**, select the environment, and refresh **GitHub Copilot** (set **Command** if `copilot` is not on `PATH`).
3. Click **Sign in**. If you already use the GitHub CLI (`gh`), Copilot can use that login and you can skip this step.

For Enterprise Cloud choose that sign-in method and enter your `ghe.com` address. On another device open the sign-in link and enter the displayed code.

### Update the CLI

If Par3 says your CLI version is not compatible, open **Settings → Providers → GitHub Copilot** and click **Update now**. Par3 updates the CLI with the tool that installed it, such as npm, Homebrew, or WinGet, once running Copilot work finishes.

Where Par3 can't run the update itself, it shows the command to copy instead. This applies to GitHub's install script and to WinGet installs for all users, which need an administrator.

Par3 runs the version you installed, not the newer one a standalone CLI downloads for itself. That is why `copilot --version` can show a newer version, and why `copilot update` does not help.

## Switch accounts safely

- Without a system keychain, approving file storage saves an **unencrypted** login in `~/.copilot/config.json` (or under `COPILOT_HOME`). Remove it there manually to sign out.
- **Sign out** affects the terminal and other providers sharing that login, stops running threads and can fall back to another account. For a `gh` login use **Switch account** to give Copilot its own login.
- **Use GitHub token** overrides the login for one instance. A `COPILOT_GITHUB_TOKEN` set for the Par3 server applies to every instance without its own token. Without one, Copilot uses the server's `GH_TOKEN`, then `GITHUB_TOKEN`, before any saved login. Selecting a [repository account](./source-control.md#several-github-accounts) doesn't switch Copilot itself.

## GitHub Enterprise

Set these under the GitHub Copilot provider settings:

- **Enterprise URI / Host**: your instance URL or hostname, such as `https://company.ghe.com` or `github.mycompany.com`. Leave it blank for GitHub.com.
- **Access token**: optional. Use a fine-grained personal access token with the **Copilot Requests** permission. Classic `ghp_` tokens are not supported. The token is stored in plain text on disk and takes priority over the saved login, so an instance with one has no sign-in or sign-out. To keep a token out of plain text, use `COPILOT_GITHUB_TOKEN` in **Environment** instead and mark it sensitive.

**Sign in** covers GitHub.com and `ghe.com` addresses. For GitHub Enterprise Server, run `copilot login --host <your-host>` on the server machine or set an access token.

Add a GitHub Copilot instance per account, for example one for GitHub.com and one for your enterprise host. Each instance has its own host and token.

## Models and context window

Select a larger context explicitly if it costs more. For custom models edit `providers.json` on the host and refresh status. `COPILOT_PROVIDER_*` variables override that file. Pick a custom agent from `.github/agents` using **Agent**. The thread's model wins.

- If a thread's saved model is no longer offered, the thread runs on Auto and says so. **Custom models** you added are always used as they are.
- Your own models work without signing in to GitHub. If `COPILOT_PROVIDER_BASE_URL` is set without `COPILOT_MODEL` or `COPILOT_PROVIDER_MODEL_ID`, Copilot does not start, so your prompts never go to GitHub by surprise.
- When Copilot reports no allowance for your plan, or Par3 cannot read it, open **GitHub Copilot usage** from the usage panel to see it on your GitHub host's Copilot settings page.

## Permission modes

- **Supervised**: Asks before edits and commands. Copilot reads files in the workspace, and runs commands it considers read-only, without asking.
- **Auto-accept edits**: Accepts edits inside the thread's folders and asks for the rest.
- **Auto**: Copilot reviews its own actions and asks about the ones it is unsure of.
- **Full access**: Runs without approval prompts, except for the few actions Copilot still asks about.

Declining an action does not end the turn. Copilot is told you declined and carries on without it. Use **Stop** to end the turn.

Company policies and sandbox escapes can still require approval in Full access. Project hooks, language servers and project MCP servers can run in Full access or after trusting the repository in Copilot CLI. Review them before granting trust.

**Stop** ends background agents. Close a conversation in the Copilot CLI before resuming it here.

## Updating from an earlier Par3

Earlier versions of Par3 ran Copilot through its ACP server. Your settings, instances, and threads carry over:

- **Threads** continue the same Copilot conversation. If Copilot no longer has it, Par3 starts a new one and gives it the thread's history.
- **Copilot Default** is now **Auto**. Threads that used it run on Auto, not on the model set in your Copilot CLI, so pick a model if you want a specific one.
- **Your own model provider** (`COPILOT_PROVIDER_BASE_URL`) needs `COPILOT_MODEL` or `COPILOT_PROVIDER_MODEL_ID` as well, which then appears as `custom/model`. Without one, Copilot does not start, so your prompts never go to GitHub by surprise. To use GitHub's models, set `COPILOT_PROVIDER_BASE_URL` to an empty value in the provider's **Environment variables**.
- **Editing an earlier message** works in older threads too. If Par3 cannot tell where that message is in Copilot's history, it says so and changes nothing.

## Coming from the ACP Registry

A Copilot agent you added from the ACP Registry keeps working, along with its threads. **Add provider** now offers this dedicated provider instead. The two don't share threads, so start new threads on **GitHub Copilot** to switch.
