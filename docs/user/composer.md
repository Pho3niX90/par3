# Messages and context

## Attach files

Drag, paste or pick up to 100 files. Mobile also accepts shares from other apps. Uploads start immediately on the thread's machine. Wait for them to finish before sending or reloading.

- Images allow 10 MiB each and 80 MiB total. Other files allow 50 MiB each, up to 2 GiB on web and desktop for local or direct LAN/Tailscale connections. Provider limits still apply. Most agents get a video path. [Antigravity](./providers-antigravity.md#skills-and-attachments) can send video to Gemini.
- On local desktop, **Folder…** gives the agent a path without uploading.
- When answering an agent's **question**, choose **Attach files**, paste an image or tap the mobile attachment button. Only custom answers support files. The 100-file limit covers the entire set of answers. The agent gets saved paths.
- Messages allow 120,000 characters. Pastes of 32 KiB or more become files. `Cmd/Ctrl+Shift+V` pastes inline and **skips [secret detection](./secrets.md)**.

Open a file chip to preview. **Unlock** uses the password on your device. Save a copy before the host file moves or disappears. Right-click media or long-press on mobile for save options. Pause a video for **Copy video frame**.

## Reference work

- Select reply or plan text and choose **Cite**. Select the quote to add a comment. Change live formatting in **Settings → Chat → Rich text composer**.
- Type `@` for a thread, project path or model. A mention leaves the workspace and model unchanged. You can also choose **Mention in composer** from a thread's sidebar menu. Agents read referenced threads on demand and can message them if you ask. See [Hand work between threads](./thread-sidebar.md#hand-work-between-threads). Dragging a thread from an unlinked environment attaches a transcript instead.
- On web and desktop, type `#` and a PR number or search term.

## Send while the agent is working

Choose **Settings → Chat → Follow-up behavior → Queue** for the next turn or **Steer** to change the current one where supported. For the opposite action, press `Cmd/Ctrl+Enter` (add Shift if that's your send shortcut) or long-press Send on mobile.

Find queued messages below the conversation or above the mobile composer. **Edit** preserves your draft. **Remove** cancels. **Send now** steers immediately, except for slash commands that must wait. On web and desktop, `Option/Alt+Up` at the start of the draft edits the newest queued message.

After a stop or restart, choose **Resume** in an empty composer to release paused messages. Mobile queues offline and resumes uploads on reconnect.

## Sidekick

Give a thread a sidekick to pair its model with a cheaper one. The thread's own model becomes the lead: it plans, writes briefs, reviews the result and commits. The sidekick explores, implements and runs tests as delegated work, which you can follow under **Agents**. Most of the tokens are then spent by the cheaper model, and the lead never reads the sidekick's intermediate output. The idea comes from Cognition's [Devin Fusion](https://cognition.com/blog/fusion-in-devin-cli), which pairs a frontier lead with a cheaper model in the same way.

- **Choose a sidekick**: From **Sidekick** next to the model picker, the compact composer menu, **Set sidekick…** in the command palette, or a thread's settings on mobile. Choose **Off** to turn it off. The sidekick must be a different model from the lead, and providers that can't lead a sidekick don't show the control.
- **Changes**: A change applies to work delegated after it. Tasks already running keep their model, and each delegated task shows the model it ran. When the sidekick's provider is disabled or signed out, it shows as inactive with the reason, and the lead won't delegate to it until you fix or clear it.
- **Precedence**: Your own instructions in a message always take precedence over the lead's sidekick routine, and plan mode doesn't delegate.
- **Costs**: **Usage** breaks down tokens and cost per model, so the lead's and the sidekick's shares appear separately. Copilot bills per request rather than per token, so a pair that uses Copilot can't be measured there; the lead batches its briefs to make fewer requests.

## Prompt stash

On web and desktop, `Cmd/Ctrl+S` stashes a draft after uploads finish. Press it in an empty composer to restore. Uploaded files require the original environment and expire after 24 hours. Choose **Attach again** if needed. Use Up and Down in an empty composer to recall sent prompts.

## Edit an earlier prompt

Choose **Edit from here** on web or desktop. **Revert and keep changes** rewinds the conversation and preserves files. **Revert files too** restores the checkpoint, **discarding your own later edits**. It requires an unshared worktree. Rewind needs provider support and can't undo external actions.

## Plan mode

Switch the composer from **Build** to **Plan** to have the agent propose a plan before it changes anything. Use the Build/Plan control, `/plan` and `/default`, or **Shift+Tab** while the composer is focused. The mode belongs to the thread. Providers that cannot plan don't show the control.

- **Act on a plan** (web and desktop): When a plan is ready, send an empty message to **Implement** it in build mode, or type feedback to **Refine** it. The arrow next to Implement starts the work in a new thread instead. Claude sometimes plans without being asked; its plan offers the same actions.
- **Review and edit**: Choose **Open plan** in the chat card, **Open** in the composer, or **Open plan** in the command palette to review the plan in the document panel. Use its outline to jump between sections. Choose **Edit** to revise the plan, or comment on individual sections and send the collected feedback. You can paste or attach screenshots in the editor and comments. **Implement** uses your edited plan; **Implement in new thread** starts the work in a separate thread. The export menu lets you copy, download, or save the plan to the workspace.
- Draft edits and comments stay on this device until you send them. Images are held only while the app is open; after reloading, attach them again.
- Turn plan mode off in **Settings → General → Plan mode** (on mobile, **Settings → Thread behavior → Composer**) to hide the control and send every turn in build mode.

## Commands and skills

Type `/` for commands or `$` for [skills](./tools.md). Use `:skill-name` to insert editable local instructions. Start provider commands at the beginning of a message.

- Par3 commands like `/model` and `/plan`, and `$` skills, work on any line.
- `/compact` reduces context where supported. `/clear` starts a new session with earlier messages still visible.
- `/fork` starts another thread through the last completed reply. Use [side chats](./thread-sidebar.md#side-chats) for a quick question.
- If a tool change hasn't applied, run **Restart agent session** from the command palette.

## Goals

With Codex, Claude, Grok Build, and OpenCode 2.2.5+, send `/goal <criteria>` (for example, `/goal all tests in packages/api pass`) so the agent keeps working across turns until the goal is met.

- `/goal` shows the current goal; `/goal clear` removes it.
- Codex, Grok Build, and OpenCode support `/goal pause` and `/goal resume` (stopping pauses the goal).
- On Claude, stopping ends the current turn but keeps the goal active for your next message.
- Sending a new goal or `/goal resume` while working interrupts the current turn unless queued; `/goal clear` and `/goal pause` interrupt only when the agent is actively working on the goal.

## Custom models and defaults

Choose a default in **Settings → Threads** on web or desktop. A project's available default takes priority over the environment's. Without either, Par3 tries your last selection. Add unlisted models in the provider’s **Models** section under **Settings → Providers** except for Antigravity.

Use Tab or Right Arrow to accept a suggested prompt (space on mobile) or Escape to dismiss. Suggestions use your plan. Disable **Settings → Threads → Suggest next prompt** to stop requests.

## Switch providers

When switching providers or resuming a fork without native history, repeat essential constraints and reattach files. The new session gets selected history, prioritizing the original request and recent turns. It can retrieve older messages. Attachments and reasoning traces don't transfer. Set `T3CODE_CONTEXT_HANDOFF_TOKEN_CAP` on the server to change the initial allowance (default 16,000 tokens, range 1,024–64,000).

## Activity log

Expand a step to inspect commands and output or **Open diff**. Under **Settings → Chat → Tool calls in chat** (**Appearance** on mobile), hide successful calls or select **Zen** to hide intermediate messages too. Approvals, questions and errors remain visible.

On web and desktop, **Settings → Chat → Screen reader announcements** reads progress. **Screen reader window title** exposes thread and project names on shared screens.

## Read replies aloud

In **Settings → Voice → Read aloud**, choose a device voice, download a model on the environment or select a paid provider. Cloud voices send reply text through your environment to that provider. Check local model licenses before commercial use. Choose **Read aloud** beside a reply to start or stop, or select text → **Read from here**. For dictation see [Voice input](./voice-input.md).
