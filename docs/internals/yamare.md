# Yamare implementation guide

Yamare maintains a desktop distribution and a project workspace on top of the T3 Code server, protocol, provider adapters and desktop shell. The existing orchestration engine owns actual runs, approvals, cancellation and parent-child relationships. The project workspace records user intent and shows results.

## Where to make changes

| Concern                                      | Primary source                                                                                                                                                                                            |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App name, bundle, data root, links           | [Yamare identity](../../packages/shared/src/yamare.ts), [build branding](../../scripts/lib/yamare-brand.ts), [thread links](../../packages/shared/src/threadLinks.ts)                                     |
| Project knowledge, roles, tasks and evidence | [Wire schema](../../packages/contracts/src/projectSpace.ts), [storage service](../../apps/server/src/project/ProjectSpaces.ts), [migration stream](../../apps/server/src/persistence/YamareMigrations.ts) |
| Context sent to an agent                     | [Rendering](../../apps/server/src/project/projectSpaceContext.ts) and the turn-start call site in the server                                                                                              |
| Sidebar, dialogs and task dock               | [Workspace components](../../apps/web/src/yamare), [client actions](../../apps/web/src/yamare/projectSpace.ts)                                                                                            |
| Worker state and checkpoints                 | [Worker task functions](../../packages/client-runtime/src/yamare/workerTasks.ts), [status groups](../../packages/client-runtime/src/yamare/taskStatusGroups.ts)                                           |
| Native builds and updates                    | [Packaging](../../scripts/build-desktop-artifact.ts), [desktop updater](../../apps/desktop/src/updates), [release scripts](../../yamare)                                                                  |
| Nightly upgrades                             | [Pin](../../yamare/upstream.json), [import](../../yamare/sync.mjs), [version mapping](../../yamare/version.mjs)                                                                                           |

## Persistence and isolation

Each project’s records live on its environment’s server in the local SQLite database. A separate Yamare migration stream avoids competing with upstream migration numbers. Writes carry an expected revision. A stale write fails so the user can retain their edits and reopen the latest data. The server validates thread membership before assigning a role. A child worker cannot become a coordinator.

Reference files are bounded UTF-8 snapshots. The turn-start path scopes context to a project and role. It marks documents as untrusted reference material. Workers receive common instructions and documents. The coordinator alone receives its role instructions and the named assistant directory. The role follows an explicit coordinator replacement. Omitting the role field from an older client preserves the current instructions. An explicit empty string clears them. An assistant’s private instructions apply only to its own conversation. Worker presets hold reusable model, role and isolation choices. They are excluded from shared context at the storage boundary and used only when the owner selects one in a delegation draft. User task notes are excluded from this path.

Delivery is tracked per provider conversation. A change to the context, a new native conversation or a relevant compaction makes delivery eligible again. Clearing context sends a removal notice where needed. A dropped prompt must not suppress a later delivery.

## Conversation and worker settings

The selected coordinator is a regular project thread with a role. Keep its full composer and original title available. A bot keeps a separate conversation. Both can receive messages outside the composer. [Role settings](../../apps/web/src/yamare/roleSettings.ts) serialize explicit permission changes on idle roles. Check unsaved choices again before dispatch, because a task panel send uses the server thread. Ordinary drafts keep the native T3 behavior. A project without a coordinator can reopen an ordinary thread without entering setup again.

A worker preset starts a fresh conversation. The client includes only selected settings in the delegation and saves them in the tracked request. On servers advertising `projectWorkerModes`, compare requested modes with the values resolved against the parent and provider before creating the checkout or launching the child. An explicit permission choice or Plan mode needs a tracked request. Missing fields on existing presets keep native inheritance. No change to a preset starts a worker.

## Task lifecycle

1. A user writes a brief and selects the intended model and isolation. Saving a personal task alone sends nothing. Delegation is a request to the coordinator. An actual worker exists only when the runtime records one.
2. For a tracked assignment the client saves the intended coordinator and message ID before the send. The server resolves an exact message and run to an application-owned child in the same project. It never picks a worker by title or recency. Ambiguous results need a human check. Named bots and follow-ups go to an existing conversation. For those, the server matches the exact client request ID, sending coordinator, destination, project and run. This also covers a worker whose original parent differs from the current coordinator. A change to the MCP thread-send key format needs a compatibility test.
   For parallel assignments, the client saves all selected task IDs in one revision before one coordinator turn. Each assignment uses a distinct `clientRequestId` based on the shared message UUID and a one-based index. Resolve each application-owned node against that exact key, coordinator, project and original or later run. A later turn can complete an approved retry. The record stays recoverable across unrelated saves. For tracked assignments, `projectDelegationWarning` checks the key, resolved model, provider and workspace before launch. The receipt compares the requested model selection and actual worktree, preserving a vendor’s resolved model name as evidence. Older unkeyed sends still require exactly one worker on the original turn. A terminal coordinator with no matching worker needs owner attention. Restore only unmodified, definitely unsent requests with a revision-checked save. An uncertain socket outcome must remain available for inspection. A change to `stableCommandId` or the delegated node format requires rechecking this mapping. Offer the control only when the environment advertises `projectTaskBatches`.
3. The worker view reads the existing thread family. It fetches the complete projection on demand when an overview omits a long response. Only IDs and status changes for pending assignments trigger receipt refreshes. The server extracts stable request keys once per coordinator or destination in materialized SQLite queries. The key lookup narrows the candidates. The original sender, project, thread, run and ownership checks still apply before recording a result.
4. A batch checkpoint identifies each local child with its parent thread, subagent node and child thread. The server checks every identity within the same project in one transaction. If a selection is stale, nothing is saved. An unfinished checkpoint uses the durable subagent projection to recover its exact result. A later follow-up cannot replace that result by timestamp or title.
5. A single completed run can supply a bounded checkpoint for an active owner record. An independent reviewer has a separate thread and evidence slot. The earlier review remains until a newer reviewer supplies evidence. The owner chooses final acceptance. An uncertain send is never retried automatically.
6. A handoff sends only selected records after the user previews or edits the message. A check-in shares the matching workers’ display metadata and links. Limits and text handling live in the contract and client modules above.

Startup and launch records should contain only the identifiers and state needed to resume the UI. Never seed development from an installed app by default. Keep the desktop profile, background services, command launcher, protocol handlers and update feed independent.

## Cross-project task list

The overview reads up to 16 visible projects per request, always on one environment. The server reuses the project receipt checks to derive owner status. It returns IDs, titles, status and timestamps. Worker rows reference local application-owned children and the most recent assignment in each conversation. A known bot target can also appear by its task link. No prompt, knowledge text, result or personal description belongs in this response.

The client listens to changes in thread state only while the overview is open. Selection fetches the individual project and checks that the original view is still active. A worker link always includes its environment. A project ID or task ID alone can occur on several machines. Keep write actions scoped to one project and test old servers, duplicate names, hidden machines, late responses and stale revisions.

## Upgrade review

An upstream merge can change provider delivery, Markdown parsing, preload/IPC, signing defaults or path ownership without a text conflict. Run the [nightly checklist](../operations/upstream-sync.md) and [release checks](../operations/03_release.md). Verify workflows remain restricted to this repository. Revisit adapter compatibility, translation keys, sidebar behavior, permissions and native packaging on every affected platform.

The sidebar, bot icons, compact bot composer and task groups adapt MIT-licensed code from [Up.computer](https://github.com/krl-gr/upcomputer/tree/c9b87f679c9eb75456a23079f47e33cafdd9ef6b). Preserve [the notice](../../third-party-licenses/upcomputer.txt) in source and distributed attribution. Project tracking and recovery are implemented against Yamare’s own contracts and orchestration projections.
