# Yamare user guide

## First project

1. [Install Yamare](./install.md) and open the [welcome page](./welcome-page.md). Select a provider or start without one.
2. [Create a project](./projects.md) in a new or existing folder. Add shared instructions and reference notes. Choose a coordinator model when ready.
3. Ask the coordinator to delegate a task. Open **Tasks** to inspect the worker’s progress, review evidence and save your decision.

## How it works

The desktop app runs a server on your computer. An environment holds its own projects, agent connections and settings. If you connect another host, it must stay awake for work there to continue. Agents use your own provider accounts. For new projects, Yamare initializes a local Git repository. An existing folder stays where you selected it.

A thread is an ongoing conversation. Use a coordinator for decisions, a bot for an ongoing specialty and a worker for a specific assignment. Choose a separate Git worktree when you need independent file edits. Check [permission modes](./permission-modes.md) before granting tools access.

[Privacy](./privacy.md) · [Data and diagnostics](./telemetry.md) · [Updates](./updating.md) · [Troubleshooting](./projects.md#troubleshooting)

## Reference guides

Yamare builds on T3 Code. Some inherited guides describe the upstream mobile apps, hosted sign-in, service endpoints or older screenshots. Use Yamare’s own downloads, private CLI, data directory and release channel. This distribution includes local desktop and web clients. Hosted services require separate setup.

### Everyday workflow

- [Working with threads](./thread-sidebar.md) — Starting threads, scratch threads, pinning, settling, snoozing, archiving, and side chats.
- [Messages and context](./composer.md) — Composer formatting, attachments, queueing/steering, `@` threads/models, `#` PRs, `/goal`, stash, and rewind.
- [Permission modes](./permission-modes.md) — Supervised, Auto-accept edits, Auto, Full access, push-hook prompts, and provider differences.
- [Diffs and workspace files](./diffs.md) — Turn diffs, branch comparisons, commits view, file editor, and inline review comments.
- [Source control](./source-control.md) — GitHub, GitLab, Forgejo/Gitea, Bitbucket (Cloud and Data Center), Azure DevOps, GitCafe, Cursor Origin, Linear and Jira issues, PR review guides, stacks, and PR watching.
- [Activity log](./activity-log.md) — Inspecting tool calls, hiding work logs / Zen mode, and screen reader announcements.
- [Subagents and delegation](./subagents.md) — Parallel T3-delegated and provider-native subagents.
- [Context in portable handoffs](./portable-handoffs.md) — How conversation context transfers across provider switches and forks.
- [Files in question answers](./question-attachments.md) — Attaching files and images when answering agent questions.
- [Terminal](./terminal.md) — Integrated host terminals, scrollback limits, custom shells, and fish config.

### Workspace tools & media

- [Built-in browser](./browser.md) — Preview tabs, profiles, viewports, element picker, annotations, recordings, and agent browser access.
- [Import browser sessions](./browser-import.md) — Copying cookies from Chrome, Safari, Firefox, Zen, or Helium into the desktop preview browser.
- [Use Yamare as your default browser](./default-browser.md) — Opening links and HTML files in Yamare on macOS.
- [Devices](./devices.md) — Live iOS Simulators, Android Emulators, physical Android devices, SSH device hosts, and Simlock pools.
- [Visual replies and MCP apps](./html-renders.md) — Inline HTML charts/diagrams/mockups and interactive MCP Apps.
- [SnapShots](./snap-shot.md) — Desktop window capture with accessibility text attached to drafts.
- [Voice input](./voice-input.md) — On-device, environment, and cloud speech-to-text dictation and transcript cleanup.
- [Prompt links](./prompt-links.md) — Shareable prefilled draft links and thread links.

### Projects, automation & customization

- [Settings and project overrides](./project-settings.md) — Scope inheritance, pinning/archiving projects, worktree cleanup, scheduled tasks, and webhooks.
- [Project configuration (`t3.json`) and actions](./t3-json.md) — Checked-in repo config, setup/dev/settle scripts, and schema reference.
- [Projects with several repositories](./multi-repo-projects.md) — Multi-repo folders, external folders, submodules, and custom worktree layouts.
- [Workflows](./workflows.md) — Durable multi-stage TypeScript workflows (Labs) with schedules, webhooks, and approvals.
- [Text generation models](./text-generation.md) — Fast/cheap API models for titles, commits, PR descriptions, and voice cleanup.
- [MCP servers and skills](./tools.md) — Adding MCP servers to agent sessions and hiding skills, in `settings.json`.
- [Appearance and themes](./appearance.md) — Built-in themes, custom palettes/CSS, background images, LaTeX math, and environment themes.
- [Custom frontends on desktop](./custom-frontends.md) — Hot reload a worktree or use your own build with your existing environments.
- [Keybindings](./keybindings.md) — Shortcuts, `keybindings.json` syntax, `when` conditions, and hardware keyboards.
- [Keyboard focus](./keyboard-focus.md) — Full keyboard workspace navigation (`F6`, sidebar, and settings).

### Providers

- [Codex](./providers-codex.md) — ChatGPT sign-in, multiple CLI accounts, image generation, async questions, Daybreak.
- [Claude](./providers-claude.md) — Multi-account `CLAUDE_CONFIG_DIR`, idle compaction, skills, MCP OAuth, Claude in Chrome, OpenRouter.
- [Grok Build](./providers-grok.md) — SDK sign-in, existing threads, MCP/plugins, and permissions.
- [Antigravity](./providers-antigravity.md) — Managed runtime, Google/Vertex sign-in methods, skills, and quotas.
- [OpenCode](./providers-opencode.md) — OpenCode 1.x/2.x, local vs. external servers, compaction, and approvals.
- [Kiro](./providers-kiro.md) — Kiro CLI V3, custom agents, and permissions.
- [Pi](./providers-pi.md) — Pi setup, extensions, thinking/speed tiers, and folder trust.
- [Muse Code](./providers-muse.md) — Muse CLI, `META_API_KEY`, and limitations.
- [fx](./providers-fx.md) — fx backends, effort, skills, and permissions.
- [GitHub Copilot](./providers-copilot.md) — Copilot CLI sign-in, context window, permissions, and moving from ACP.
- [ACP providers](./providers-acp.md) — ACP Registry agents and local ACP commands.

### Remote, mobile & integrations

- [Remote access](./remote-access.md) — T3 Connect, LAN/Tailscale pairing, desktop SSH, multi-route failover, load balancing, and linked environments.
- [T3 Connect troubleshooting](./t3-connect-troubleshooting.md) — Diagnosing tunnel, port 7844, DNS, clock, and account errors.
- [Mobile notifications](./mobile-notifications.md) — Push alerts, iOS Live Activities/widgets, and Android Live Updates.
- [Home Screen widgets](./home-screen-widgets.md) — Phone widgets that agents build from your data, refreshed by scheduled tasks.
- [Guest links](./guest-links.md) — Sharing a live thread with a teammate in their browser (no account needed).
- [Outside agents](./outside-agents.md) — Connecting Claude Code, Codex, ChatGPT, or bots to T3 Code over MCP, plus `t3 thread` host scripting.
- [Secrets](./secrets.md) — 1Password CLI references and private in-thread agent secret cards.
- [1Password service account](./secrets-1password-service-account.md) — Headless 1Password setup with a service account token.
- [1Password Connect](./secrets-1password-connect.md) — Headless 1Password setup with a Connect server.

### Operations, monitoring & admin

- [Running T3 Code in the background](./background-service.md) — Background user service, `service.env`, Linux OOM protection, and `t3 doctor`.
- [Updating Yamare](./updating.md) — Stable releases, previews and remote environments.
- [Usage and limits](./usage.md) — Token/cost tracking, custom model pricing, pooled subscription quotas, CLIProxyAPI hubs, and HTTP quota sources.
- [Maintenance, power, and diagnostics](./diagnostics.md) — Background activity profiles, keep awake, Diagnostics UI, and `t3 trace`.
- [CLI reference (`t3`)](./cli.md) — Complete overview of `t3` subcommands.
- [Product usage data and diagnostics](./telemetry.md) — Local defaults and optional diagnostic exports.
- [Triage an issue](./triage.md) — Letting an agent investigate a T3 Code bug and draft an issue.
- [Managed policy](./managed-policy.md) — Machine-wide enterprise configuration via JSON, macOS profiles, and Windows GPO/registry.
- [Open source licenses](./open-source-licenses.md) — Viewing third-party license notices in the app.
