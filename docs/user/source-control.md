# Git, diffs and pull requests

## Connect an account

Install Git and sign in on the machine running your agents. Enable the host in **Settings → Source control & issues** and choose **Rescan**. Git clone, fetch and push need their own SSH or HTTPS credentials.

| Host            | Sign in                                                                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub          | [`gh`](https://cli.github.com/) 2.81.0+ → `gh auth login`, a saved token or `GH_TOKEN`. For Enterprise use `--hostname` or `GH_ENTERPRISE_TOKEN` and `GH_HOST`.  |
| GitLab          | [`glab auth login`](https://gitlab.com/gitlab-org/cli)                                                                                                           |
| Forgejo / Gitea | `fj --host https://your-server auth add-token` or `gt auth login --host https://your-server` (gt 2.0+, including subpaths). Use full URLs with multiple servers. |
| Bitbucket       | [Cloud token](#bitbucket-tokens) or [Data Center](#bitbucket-data-center)                                                                                        |
| Azure DevOps    | `az extension add --name azure-devops` then `az login`                                                                                                           |
| GitCafe         | Saved token, `CAFE_TOKEN` and `CAFE_HOST`, or `cafe auth login --host https://git.cafe/api`                                                                      |
| Cursor Origin   | `origin auth login` then `origin auth setup-git` if push prompts                                                                                                 |
| TanStack Source | Saved token, `SRC_TOKEN` or `src auth login --web`                                                                                                               |

### Several GitHub accounts

Update all clients first. On web or desktop select a `gh` account per owner in **Source control & issues → GitHub** or per repository in project **Source control**. Saved tokens and `GH_TOKEN` override these choices. Otherwise Par3 tries repository, owner, host, then active `gh` login.

Restart agent sessions after switching and verify the account before writing. Explicit provider credentials, external OpenCode, Copilot and Enterprise Server can use different logins. See [Copilot](./providers-copilot.md).

### Bitbucket tokens

In **Source control & issues → Bitbucket Cloud**, prefer a repository, project or workspace access token. Grant repository and PR read/write, pipeline read for logs or write for reruns. Publishing requires a workspace token with `repository:admin`.

For account-wide access, clear **Access token** first and use your Atlassian email and **Create an API token**. Review the preselected permissions and expiry. Server equivalents are `T3CODE_BITBUCKET_ACCESS_TOKEN` or `T3CODE_BITBUCKET_EMAIL` and `T3CODE_BITBUCKET_API_TOKEN`.

### Bitbucket Data Center

For version 8+, save the server's web URL including any subpath and a repository-write token from **Manage account → HTTP access tokens**. Use `PROJECT/repository` or `~user/repository`. Creating repositories needs project admin access.

## Show Git actions

On web and desktop enable **Settings → Appearance → Thread details → Git actions**. Canceling a push leaves completed commits and any accepted push in place.

## Start, clone, or publish a project

Choose **Add Project** to select a host or paste a Git URL. **New project** initializes a repository in the existing folder set in **Settings → Threads → Projects folder**, or under `~/.t3/projects` when that is empty. For a local repo without a remote, **Git actions → Publish Repository** adds `origin` and pushes your commits.

- **Folders of several repositories**: Par3 identifies such a folder by the repositories inside it, so the same set of repositories on another machine is the same project for grouping, load balancing, and delegation, whatever the folder is called. To make that explicit when some are not cloned yet, list them under `repositories` in a `par3.json` at the root of the folder, each with a `path` and a `url`.
- **Add to another machine**: Clones a project onto another connected machine and offers to copy the local files Git ignores, such as `.env`. A folder of several repositories clones each of them into the new folder and writes a `par3.json` listing them, and ignored files are offered per repository. If one repository fails, retry resumes from it and keeps the ones already cloned.

## Review turn changes

On web or desktop open **Diff** in the right panel. In the source picker choose **Latest turn** or **Turn** and a number. Select lines and leave comments, then send the collected feedback from the composer. These comments go to the agent.

- **Uncommitted** shows working changes. **Changes** compares against the base branch. **Commits** lists up to 100 recent local commits. Use the repository picker for [multi-repo projects](./multi-repo-projects.md).
- Search loaded files with `Cmd/Ctrl+F`. Change layout, colors or whitespace handling in **Settings → Diffs & pull requests**.
- Open workspace files from the diff or chat. Edits save automatically and require `filesystem:write` remotely. Outside files are read-only. Use **Open in panel** to keep a file beside chat.

## Create, review, and merge pull requests

Use **Git actions** to commit, push and open a PR. In **Pull requests**, draft comments stay local until submitted. **Load new commits** before submitting or merging if the branch changed. On mobile choose **Work on PR** to start a worktree on that branch.

- Enable **Settings → Source control & issues → Review guides**, then **Guide → Write guide** for a Claude, Codex or Grok Build walkthrough. Use **Rewrite guide** after pushes.
- To route PRs through another machine signed into the same account, enable **Settings → Environments → Pull request sharing** (**Pull request routing** on mobile) on both. Grant **Read and act** only to machines you control.

## Linked pull requests and watching

Manage PRs in **Linked items**. Ask the parent agent to watch a PR or toggle the eye in thread details. Required checks passing, failures, approval requests, reviews, comments, conflicts and merge or closure can wake the agent. Toggle off to stop watching without stopping the thread.

Watching also ends on merge, close, Stop, settlement, archive, ten consecutive comment-only wakes or eight consecutive read failures. Unsupported hosts can save links without tracking status.

## GitHub stacks

**Merge stack** includes every open layer below the selected PR. **Rebase stack** rewrites remote branches bottom-up and can restart checks. It leaves your checkout alone.

## Resolving merge conflicts

When a merge, rebase, cherry-pick, or revert stops on conflicts, Par3 notices it whoever started it (you, an agent, or a terminal). The thread header shows the number of conflicts, and the Git action becomes **Resolve conflicts**. It opens the **Conflicts** panel, which lists each conflicted file for the thread's repository (one section per repository when a thread works in several).

- **Update from base** (web and desktop): On a conflicting pull request, merges the base branch into the pull request's branch on your machine, using the thread's own checkout when it is already on the branch and checking the pull request out first otherwise. A clean merge is left ready to push; conflicts open the panel. It needs a clean working tree, and **Resolve conflicts** still hands the work to an agent instead.
- **Per file**: Accept **ours** or **theirs**, or choose **Merge…** to open the three-pane view: ours on the left, theirs on the right, and the result in the middle. The result starts with every change only one side made already applied; real conflicts show the original text. Use the arrows between the panes to take a side, ignore it, or take both in either order, and edit the result freely. Undo reverses a choice together with its text. **F7** and **Shift+F7** move between conflicts. **Apply** saves the file and moves to the next one, and asks first if conflicts remain. If the file changed while it was open, Par3 asks you to reload it.
- **Resolve simple conflicts**: Merges each conflict again word by word and settles the ones where the two sides changed different words; it leaves real conflicts alone. **Ask agent** sends the list of conflicted files to the thread's agent, which resolves and stages them but does not continue or abort. Agents can also check and resolve simple conflicts themselves.
- **Rebases swap the sides**: **ours** is the branch you are rebasing onto and **theirs** is your commit being replayed. The labels above each pane name the branch or commit, so read those rather than the words. Binary files, very large files, and files stored through Git LFS or another filter can only be resolved by taking one side.
- **Continue** finishes the operation once nothing is left to resolve; a rebase may stop again with conflicts from its next commit. **Abort** returns the repository to how it was before the operation. If it was started outside Par3, uncommitted edits that existed beforehand can be discarded, so check before confirming. Resolving is unavailable while an agent is working in the same repository.
- **Mobile**: Accept a side for each file, resolve simple conflicts, ask the agent, and continue or abort, but not merge a file by hand. Files are never downloaded to the phone.

## Issues

Choose **Open issues** in the command palette and **Link to this thread** to track one. Remote writes require `source-control:write`. In **Settings → Source control & issues** connect:

- **Linear** with an API key and project teams. New issues default to the first team. Full URLs can reach other issues your account can access.
- **Jira Cloud** with site, email and [API token](https://id.atlassian.com/manage-profile/security/api-tokens), then bind projects. Service Management comments default to **Internal note**. Choose **Reply to customer** for a public reply.

### Jira issues

Set your Jira site in **Settings → Integrations → Jira** (on mobile, in the server's source control settings), for example `https://company.atlassian.net`. When a thread's branch name contains an issue key such as `feature/ABC-123-login`, the thread details card and the mobile Git overview show the issue under the branch. Click it to open the issue in Jira.

- **Summary and status**: Add an API token. For Jira Cloud, enter your account email and an [API token](https://id.atlassian.com/manage-profile/security/api-tokens). For Jira Server or Data Center, leave the email empty and enter a personal access token. The token stays on the server.
- **Project keys**: By default only uppercase keys in branch names count, so `ABC-123` works but `abc-123` does not. Add **Jira project keys** to match those projects in any case, and in pull request titles too. With project keys set, issue keys in chat messages also link to their issues, and the latest few issues the chat mentions appear under the branch too, or on their own in a project folder that is not a repository. Projects can set their own keys.
- **Plan files**: Markdown files in the workspace whose path names an issue, such as `docs/ABC-123-plan.md`, appear under that issue so you can open them from the thread details card. The list refreshes when a turn finishes. Files in folders Git ignores do not appear.

## Troubleshooting

- **Background fetch or start from origin cannot authenticate, but `git fetch` works**: These fetches never prompt, so Par3 clears `GIT_ASKPASS` for them. For a noninteractive helper, set both `GIT_ASKPASS` to the helper path and `T3CODE_GIT_PRESERVE_ASKPASS=1` on the host, then restart. This preserves only Git’s helper. SSH prompts and interactive Git Credential Manager dialogs stay disabled, including on Windows. See [service.env](./background-service.md#configure-the-service-environment).
- **Fork PR badge missing**: Set upstream with `git branch --set-upstream-to=<remote>/<branch>`.
