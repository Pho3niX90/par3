# GitHub Copilot

Run the [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli) on your Par3 server with your Copilot plan. It works with GitHub.com, GitHub Enterprise Cloud with data residency (`*.ghe.com`), and GitHub Enterprise Server. GitHub Copilot is on by default, and once the CLI is found and signed in it leads the provider list, so new threads use it unless a project or thread picks another provider.

## Set up GitHub Copilot

1. Install the CLI on the server machine: `npm install -g @github/copilot`.
2. Open **Settings → Providers**, select the environment, and refresh **GitHub Copilot** (set **Command** if `copilot` is not on `PATH`).
3. Click **Sign in**. If you already use the GitHub CLI (`gh`), Copilot can use that login and you can skip this step.

### Update the CLI

If Par3 says your CLI version is not compatible, open **Settings → Providers → GitHub Copilot** and click **Update now**. Par3 updates the CLI with the tool that installed it, such as npm, Homebrew, or WinGet, once running Copilot work finishes.

Where Par3 can't run the update itself, it shows the command to copy instead. This applies to GitHub's install script and to WinGet installs for all users, which need an administrator.

Par3 runs the version you installed, not the newer one a standalone CLI downloads for itself. That is why `copilot --version` can show a newer version, and why `copilot update` does not help.

## Sign in and out

- **Same computer**: GitHub's sign-in page opens in your browser. Approve Copilot and Par3 updates.
- **Another device**: Par3 shows a code. Open the link, enter the code, and approve Copilot.
- **GitHub Enterprise Cloud**: If your company signs in on its own `ghe.com` address, pick **GitHub Enterprise Cloud** as the sign-in method and enter the address.
- **No system keychain**: Copilot keeps your login in the server's keychain. On a server without one, such as many headless Linux machines, Par3 asks before Copilot saves it unencrypted in `config.json` in Copilot's folder: `~/.copilot`, or your `COPILOT_HOME`. Copilot cannot remove a login saved this way, so delete it from that file to sign out.
- **Switch account** switches Copilot to the account you sign in with next.
- **Sign out** also signs out Copilot in the terminal and other GitHub Copilot providers that use the same login, and stops their running threads. If Copilot has another saved account, or `gh` is signed in, Copilot uses that login next.
- **GitHub CLI login**: **Sign out** is unavailable while Copilot uses the `gh` login. Use **Switch account** to give Copilot its own login. Running `gh auth logout` also stops Copilot using it, but signs you out of `gh` everywhere on that computer.
- **Token**: To use another account for one instance, choose **Use GitHub token** on that instance and paste the token. It overrides the saved login, so that instance has no sign-in or sign-out. A `COPILOT_GITHUB_TOKEN` set for the Par3 server itself applies to every instance without its own token. Without one, Copilot uses the server's `GH_TOKEN`, then `GITHUB_TOKEN`, if either is set, before any saved login.
- **Repository accounts**: The [GitHub account you choose for a repository](./source-control.md) never changes the account Copilot runs on. An instance with its own `COPILOT_GITHUB_TOKEN` also gives the repository's account to `gh`; other instances leave `gh` on its own login.

## GitHub Enterprise

Set these under the GitHub Copilot provider settings:

- **Enterprise URI / Host**: your instance URL or hostname, such as `https://company.ghe.com` or `github.mycompany.com`. Leave it blank for GitHub.com.
- **Access token**: optional. Use a fine-grained personal access token with the **Copilot Requests** permission. Classic `ghp_` tokens are not supported. The token is stored in plain text on disk and takes priority over the saved login, so an instance with one has no sign-in or sign-out. To keep a token out of plain text, use `COPILOT_GITHUB_TOKEN` in **Environment** instead and mark it sensitive.

**Sign in** covers GitHub.com and `ghe.com` addresses. For GitHub Enterprise Server, run `copilot login --host <your-host>` on the server machine or set an access token.

Add a GitHub Copilot instance per account, for example one for GitHub.com and one for your enterprise host. Each instance has its own host and token.

## Models and context window

- **Models**: Listed from your Copilot account. **Copilot Fusion** lets Copilot choose models for each task, at the **Effort Level** you pick from those in your plan. Accounts without Fusion see **Auto** instead. Models your organization has turned off are hidden. What GitHub says about a model, such as how long its maker keeps your data or when it retires, shows under its name. If a thread's saved model is no longer offered, the thread runs on Auto and says so. **Custom models** you added are always used as they are.
- **Your own models**: Models you add to the Copilot CLI's `providers.json` on the server machine appear too, as `provider/model`. Refresh the provider's status after you edit the file. A model you set with the CLI's `COPILOT_PROVIDER_*` variables appears as `custom/model`, and replaces the ones in `providers.json` as it does in the CLI. Add them in the instance's **Environment variables**, or set them for the server. Your own models work without signing in to GitHub. If `COPILOT_PROVIDER_BASE_URL` is set without `COPILOT_MODEL` or `COPILOT_PROVIDER_MODEL_ID`, Copilot does not start, so your prompts never go to GitHub by surprise.
- **Context window**: Models use their larger window when it costs the same per token as the standard one. Where it costs more, Par3 uses it only when you pick it.
- **Custom agents**: Your own Copilot agents and those in the project's `.github/agents` appear under **Agent** in the model picker. The thread keeps the model you picked, even if the agent names another one.
- **Usage** shows your allowances under **Limits**. Turn on **Show in Usage** for GitHub Copilot to see **Tokens** and **Cost** from local Copilot sessions, including CLI sessions and subagents. Forked conversations count shared calls once. Cost estimates use API prices and can differ from the credits or premium requests charged to your plan.
- When Copilot reports no allowance for your plan, or Par3 cannot read it, open **GitHub Copilot usage** from the usage panel to see it on your GitHub host's Copilot settings page.
- Par3 reads individual model calls from `~/.copilot/session-state` on the server, or from `session-state` under `COPILOT_HOME`. Sessions without those records and deleted sessions that were never scanned cannot be counted.

## Permission modes

- **Supervised**: Asks before edits and commands. Copilot reads files in the workspace, and runs commands it considers read-only, without asking.
- **Auto-accept edits**: Accepts edits inside the thread's folders and asks for the rest.
- **Auto**: Copilot reviews its own actions and asks about the ones it is unsure of.
- **Full access**: Runs without approval prompts, except for the few actions Copilot still asks about.

Declining an action does not end the turn. Copilot is told you declined and carries on without it. Use **Stop** to end the turn.

### Your Copilot settings

Par3 follows the Copilot CLI's own `settings.json` on the server machine: its sandbox, allowed and blocked URLs, disabled skills, extra skill folders, memory, image generation, and co-author line. Changes apply on the first message you send after the current turn and any background commands and agents finish. Use **Stop** to end that work sooner.

- **Sandbox**: When Copilot needs to run a command outside its sandbox, it asks first, even in **Full access**.
- **A project's own commands**: Hooks in `.github/hooks`, language servers in `.github/lsp.json`, and MCP servers in the project's agent files run in **Full access**, or in any mode if you have trusted the repository's root folder in the Copilot CLI. Otherwise the project's agents still work, without those servers.

### Company policies

If your company manages Copilot, its [managed settings](https://docs.github.com/en/copilot/how-tos/administer-copilot/manage-for-enterprise/use-managed-settings/deploy-managed-settings) apply in every permission mode, as they do in the Copilot CLI. Commands your company blocks do not run. When it sets command rules or turns off automatic approval, **Full access** can still ask before running commands.

## Work with threads

- **Steering**: A follow-up joins the running turn. If a command is running, Copilot moves it to the background and keeps it going.
- **Background agents**: When an agent Copilot left running finishes, its result arrives as a new turn. **Stop** also ends those agents.
- **Fork, rewind, and `/compact`** are supported. Add instructions after `/compact` to say what the summary should keep.
- **Background commands**: A command Copilot leaves running keeps updating its output in the thread after the turn ends.
- **Stop and resume**: **Resume** continues a stopped turn where it left off. Interrupting with a new message leaves background commands and agents running.
- **Skills and commands**: Copilot's own skills appear in the composer's `$` menu. `/review`, `/security-review`, `/research`, `/rubber-duck`, and `/init` work as they do in the Copilot CLI.
- **`/init suppress`**: Turn off `/init` suggestions in the current folder. The command itself sends no prompt to the model. If you press **Stop** before Copilot replies, the change may still take effect. It's safe to send the command again to confirm.
- **MCP servers**: Copilot loads the servers from its own config. If one needs you to sign in, Par3 shows a sign-in link.
- **Copilot in the terminal**: If you continue the same conversation in the Copilot CLI, close it there before you send another message in Par3.
- **Images**: Images Copilot generates appear in its reply.
- **Text generation**: Copilot can write thread titles, commit messages, and PR descriptions. Each one counts against your Copilot plan.

## Updating from an earlier Par3

Earlier versions of Par3 ran Copilot through its ACP server. Your settings, instances, and threads carry over:

- **Threads** continue the same Copilot conversation. If Copilot no longer has it, Par3 starts a new one and gives it the thread's history.
- **Copilot Default** is now **Auto**. Threads that used it run on Auto, not on the model set in your Copilot CLI, so pick a model if you want a specific one.
- **Your own model provider** (`COPILOT_PROVIDER_BASE_URL`) needs `COPILOT_MODEL` or `COPILOT_PROVIDER_MODEL_ID` as well, which then appears as `custom/model`. Without one, Copilot does not start, so your prompts never go to GitHub by surprise. To use GitHub's models, set `COPILOT_PROVIDER_BASE_URL` to an empty value in the provider's **Environment variables**.
- **Editing an earlier message** works in older threads too. If Par3 cannot tell where that message is in Copilot's history, it says so and changes nothing.

## Coming from the ACP Registry

A Copilot agent you added from the ACP Registry keeps working, along with its threads. **Add provider** now offers this dedicated provider instead. The two don't share threads, so start new threads on **GitHub Copilot** to switch.
