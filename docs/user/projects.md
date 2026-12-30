# Set up a project and coordinate work

Start with a project and one conversation. You can ask for subagents directly in chat, just as in T3 Code. A coordinator gives the project a main thread to return to. Bots and worker presets are optional.

| When you want to…                                 | Use            | What the next assignment keeps                                                                                 |
| ------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------- |
| Work directly in a conversation                   | Regular thread | That thread’s history                                                                                          |
| Make decisions and collect results in one place   | Coordinator    | The selected thread and its history, plus instructions for the coordinator                                     |
| Keep consulting the same specialist               | Bot            | The bot’s existing conversation, role, model and permissions                                                   |
| Get a fresh opinion with the same setup each time | Worker preset  | The selected instructions, model, permissions and workspace choice. Each assignment starts a new conversation. |
| Send a one-off task                               | New worker     | The brief and settings for that assignment                                                                     |

All project conversations receive the shared project instructions and knowledge. A new worker has a separate conversation. The coordinator can include relevant information in the brief, and the worker can use tools that its permissions allow.

## Start with a thread

1. Choose **Start → Create a project**. Enter a name, then choose **New folder** or **Existing folder**. A new local project starts as a Git repository under `~/.yamare/projects` by default. An existing folder stays where it is.
2. Select your model and permissions. Choose **Start a regular chat** to open a thread. You can ask it to delegate immediately. If no provider is ready, choose **Save changes** and use **My tasks** until you connect one.
3. When you want this thread to be the project’s main conversation, open it and choose **Set up coordinator** under the project. Check the selected thread, then choose **Use this thread**. Its messages, model and permissions stay in place. No extra message is sent.

## Set up the coordinator

You can start with a coordinator during project setup. Select the model and permissions, then choose **Create coordinator**. An existing conversation in the same project can also take this role. A project can have one coordinator.

- **Coordinator instructions** govern how it delegates, requests review and reports decisions. Choose **Use coordinator template** for a starting point. These instructions follow the role if you replace its conversation.
- **Project instructions** apply to every conversation and worker in this project. Reserve them for shared rules and context.
- **Project knowledge** holds reference notes. **Add text** stores a document. **Add files** copies supported text files. Check the content before sharing it with providers.

Return to the main conversation under the project name. Use **Project instructions** to change its setup. **Tasks** opens the optional task panel. You can keep it closed and work entirely in chat.

### Starter instructions

Adjust this to the project’s permissions and goals.

> Keep decisions in this conversation. When I ask you to delegate, assign one concrete outcome per worker. Give each worker acceptance criteria and ask for evidence, remaining risks and a link to the result. Isolate parallel edits in separate worktrees.
>
> Start with decisions you need from me. Then summarize completed work, active work and blockers. Keep unanswered questions visible. Ask before changing the scope or provider. Have a separate reviewer check substantial changes. Leave final acceptance to me.

Try a first request in the coordinator chat.

> We need a plan to ship the first desktop release. Delegate a read-only review of the build instructions and a separate review of the test plan. Ask each for the biggest risk and the evidence behind it. Bring me the two findings and the decision I should make first. Leave files unchanged.

## Bots and workers

Open **Bots and workers** from the project’s menu, the settings icon next to **Projects**, or the project task panel. The window shows settings for one project at a time. Creating or saving a role does not start a task.

### Keep a specialist’s conversation

Choose **New bot**. Choose a new conversation or keep an eligible thread under **Bot conversation**. Select **Developer**, **Reviewer** or **Researcher** for editable starting instructions, or write your own. Choose **Create bot**. The **Bots** section appears after you add your first bot. One example is a release editor who should remember how you revised previous announcements.

In the sidebar, open a bot to continue its chat. Its settings button lets you edit the role. **Change in chat** opens the conversation’s model and permission controls. Changing permissions on an idle bot or coordinator saves the choice without sending a message. If a change is pending, resolve it before sending work from the task panel. Removing a bot returns its conversation to **Threads**.

### Reuse a setup with a fresh worker

Choose **New preset**. Give it a name, instructions, model and workspace preference. A new bot or preset starts with the coordinator’s model when available. Choose another account explicitly if the selected one is offline.

**Permissions** normally follow the coordinator. Expand this section to choose a supported mode or **Start in Plan mode**. A worker cannot exceed the coordinator’s permissions. Text such as “leave files unchanged” is an instruction to the model. For approval prompts, select **Supervised**. See [permission modes](permission-modes.md).

Choose **Save preset**. Use **Assign** to open a task with that setup, or pick it when delegating, requesting review or preparing a batch. For instance, **Bot · Reviewer** continues a conversation. **Worker · Reviewer** starts a fresh one. You can override settings for a single task. The coordinator and the selected worker see the role instructions for that assignment. Other saved presets stay out of their context. A request typed in chat can use a bot by name. Select a saved preset in the task panel to include its exact settings.

## Delegate, follow up and review

- Under **My tasks**, choose **+** and save a title, notes and status. The task title is copied into a new delegation. Notes stay private by default. Choose **Include task notes** to copy them into the editable brief. Review the text before sending.
- Under **Worker tasks**, choose **+** or **Delegate a task**. Write a brief. When the project has bots, **Assign to** lets you reuse one by name or choose **New worker**. A bot keeps its own model and conversation. Its assignment is tracked automatically. For a new worker, select a model and choose a shared folder or separate Git worktree. A worktree needs a Git repository with a commit. Generated branches use `yamare/` by default. Change it in **Settings → Worktrees → Branch prefix**. A new worker starts with **Track in My tasks** selected. Clear it for a one-off assignment with inherited permissions. Choosing explicit permissions or Plan mode keeps the assignment tracked so the server can check those choices before launch. **Send to coordinator** asks the model to launch the worker. Confirm the actual model and worker in the resulting thread.
- Open a row to read the result, respond to a pending question, stop active work or follow up in the same worker conversation. **Request review…** asks for a fresh reviewer. Pick the reviewer’s provider and model separately. Use the original worker link and evidence to define what to check.
- Tracked results move to **To Verify**. Check the output and reviewer’s evidence before changing the owner record to **Done**. A completed worker run can still leave unresolved work. A follow-up can make a previous review stale. The last review stays available while a replacement is running and survives a failed attempt. Interrupted or failed assignments need attention.
- For workers started in chat, **Save checkpoint** creates an owner record. **Update checkpoint** refreshes a matching record. Full results stay in their threads. Saved evidence is limited to 4,000 characters for each worker and reviewer and is marked when excerpted.

### See all projects

With more than one project, select **All projects** in the sidebar and open **Tasks**. You can also use the grid beside the project name in the task panel. **My tasks** groups your saved tasks by status. **Worker tasks** lists worker conversations, including local workers launched in chat. Search by title or project. The overview skips archived projects and computers hidden in the sidebar.

Open an owner task to see its notes and evidence. **Back to tasks** restores the overview and its filter. Opening a worker takes you to the original conversation. Use **+** and choose the destination project to add a task. Select one project from the menu at the top to delegate a batch, check in or prepare a handoff. These actions always stay within that project.

The desktop remembers the last open tab and whether you used the overview. Searches and unfinished drafts stay in memory. An overview can show up to 500 local worker conversations per project, with active work first. A disconnected server or older version can leave gaps. Refresh after reconnecting.

### Delegate several saved tasks

In **My tasks** choose **Delegate…**. This option appears when the coordinator has at least one unassigned task in **To Do** or **Idea**. Filter the list first to narrow your choices. Select independent tasks, then review each title and write a brief. With an empty brief, the title is the entire assignment. You can choose **Include task notes** separately for each worker and remove any sensitive text. Edits here leave the original title and notes unchanged.

Choose an available provider and model for each worker. Separate Git worktrees are selected by default and start from the coordinator’s last commit. Uncheck the worktree option for a shared folder. Only use shared folders for parallel changes when you have considered how the edits might overlap.

**Send to coordinator** submits one request with the checked assignments. The coordinator asks for one worker per task. Check the actual models under **Worker tasks**. An agent can decline, reach a usage limit or omit a request. The matching tasks retain their results independently. If the coordinator finishes with no matching worker for a task, that task moves to **Needs You**. Inspect the conversation before clearing its request or trying again. An approved retry can still attach the result in a later turn on the same coordinator if it uses the original request ID.

Yamare checks tracked worker launches through `delegate_task` against your requested provider, model, workspace and any explicit permission or Plan settings. A mismatch blocks the launch. If a recorded worker differs from the request, you'll see a warning on the task. This check covers tracked assignments in Yamare. It cannot stop a model from using other tools allowed by its permissions. A separate worktree isolates file edits and still has access to your machine within the agent’s permissions.

### Track a group of workers

Open **Worker tasks** and choose **Track workers…**. Use the filters first to narrow the list. Review the selected workers, uncheck any you want to leave out, then choose **Save to My tasks**. The batch includes only new workers with a verifiable conversation in this project. A worker already linked as an author or reviewer is skipped.

A batch saves the conversation link, title and available result for each selected worker. It leaves space for your own notes. Results from active assignments appear when the worker finishes, even after you restart Yamare or replace the coordinator. An interrupted or empty result goes to **Needs You**. The action never repeats a request or sends a message.

## Check in or hand work over

**Check in** prepares a status request from the matching workers’ names, statuses and links. Filter by text or status to narrow the list. Review or edit the request before sending. The coordinator is asked to report decisions, evidence and unresolved work using read-only tools. Tool permissions come from the conversation’s [permission mode](permission-modes.md).

**Copy checkpoint** copies matching records as Markdown. Treat it as sensitive, especially when it includes owner notes.

To replace a long-running coordinator, open **Project instructions**, choose **New conversation**, pick a model and create the replacement. Under **My tasks**, optionally filter the list, choose **Prepare handoff**, check the matching records to share, inspect the message, redact anything private and choose **Send handoff**. A replacement gets shared project context and the handoff you select. Earlier conversations remain in Threads. Return to one by selecting it as coordinator again.

## What persists

Project instructions, documents, roles, tasks, decisions and evidence live in the environment hosting the project. Project agents receive shared instructions and knowledge, including delegated children. A text file is a snapshot. Replace it when its source changes. The project allows 16,000 instruction characters, up to 50 documents totaling 40,000 characters, 20 bots, 30 presets and 500 personal tasks.

Context changes apply to later turns. Deleting a note cannot recall earlier input already sent to a provider. Restarting Yamare can recover links to assignments without replaying the send. Keep credentials and unrelated private data out of project knowledge. See [privacy](privacy.md).

## Troubleshooting

| What you see                               | Next step                                                                                                                    |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| No agent is ready                          | Open **Settings → Providers**, install or authenticate a provider on this environment, then return to the project.           |
| Coordinator is waiting                     | Open its conversation and answer the pending question or approval.                                                           |
| Delivery unconfirmed                       | Check the coordinator conversation and refresh the task. Avoid repeating a send until you know whether the original arrived. |
| Several workers on one single-worker brief | Yamare leaves an ambiguous link unresolved. Inspect the worker threads and save the correct checkpoints explicitly.          |
| Project changed while editing              | Copy your changes and reopen the project or task to edit the latest revision.                                                |
| I need the entire report                   | Use **Open worker** or **Open reviewer** to inspect the source conversation.                                                 |
