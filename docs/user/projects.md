# Set up a project and coordinate work

A Yamare project connects a folder, a coordinator conversation, shared instructions, reference documents, specialists and tasks. A project can start empty. You can also use an existing folder without moving its files.

## Set up the coordinator

1. On the welcome screen choose **Start**. Select **Create a project** or the plus beside **Projects**.
2. Enter a name, choose **New folder** or **Existing folder**, and create or open the project. A new local project starts as a Git repository under `~/.yamare/projects` by default.
3. Choose **New conversation** for the coordinator and select an authenticated model. You can select an existing conversation from this project, or choose **Set up later**. No provider is needed for personal task notes.
4. Choose **Use coordinator template** to fill **Coordinator instructions**. Edit how the coordinator assigns work, reports decisions and asks for review. These rules follow the role if you replace its conversation. Put the brief that everyone needs in **Project instructions**. Every project conversation and worker gets that brief and the shared knowledge.
5. Add a reference note. **Add text** stores a document. **Add files** copies supported text files. Check the content before sharing it with providers.
6. Choose **Create coordinator**. Return to this ongoing conversation through **Bots → Coordinator**. Use **Project instructions** to change the setup.

### Starter instructions

Adjust this to the project’s permissions and goals.

> Keep decisions in this conversation. When I ask you to delegate, assign one concrete outcome per worker. Give each worker acceptance criteria and ask for evidence, remaining risks and a link to the result. Isolate parallel edits in separate worktrees.
>
> Start with decisions you need from me. Then summarize completed work, active work and blockers. Keep unanswered questions visible. Ask before changing the scope or provider. Have a separate reviewer check substantial changes. Leave final acceptance to me.

Try a first request in the coordinator chat.

> We need a plan to ship the first desktop release. Delegate a read-only review of the build instructions and a separate review of the test plan. Ask each for the biggest risk and the evidence behind it. Bring me the two findings and the decision I should make first. Leave files unchanged.

## Give specialists their own conversations

Use **Bots → +**. When the project has an available conversation, **Bot conversation** lets you keep its history and model. Choose **New conversation** for a fresh start. The coordinator and delegated workers have their own roles and cannot be selected here. Choose **Developer**, **Reviewer** or **Researcher** for an editable starting role, or give your bot a custom name and instructions. Select an available model. For example, a release editor could turn verified results into a change summary and flag unverified claims. Its role applies to its own conversation. Ask the coordinator to consult that bot by name to reuse the existing conversation.

A new worker is useful for an isolated assignment or independent review. **Worker tasks** tracks delegated work under the current coordinator. A bot can remain available across many assignments.

### Reuse a worker setup

Use **Tasks → Worker tasks → Presets**. Name a preset, choose **Developer**, **Reviewer** or **Researcher** for a starting point, edit the instructions, choose a model and set the worktree preference. Choose **Save preset**. Use **New preset** in the selector to save another one.

Each assignment with a preset starts a fresh worker. A named bot continues its own conversation. Select a preset on an individual assignment, a review or each checked task in a batch. Check the visible model, instructions and workspace before sending. You can override the model and workspace for a single task. Choose another available model explicitly if the saved one is offline. The coordinator and the selected worker see the role text. The other presets stay in the project.

## Delegate, follow up and review

- Under **My tasks**, choose **+** and save a title, notes and status. The task title is copied into a new delegation. Notes stay private by default. Choose **Include task notes** to copy them into the editable brief. Review the text before sending.
- Under **Worker tasks**, choose **+** or **Delegate a task**. Write a brief. When the project has bots, **Assign to** lets you reuse one by name or choose **New worker**. A bot keeps its own model and conversation. Its assignment is tracked automatically. For a new worker, select a model and choose a shared folder or separate Git worktree. A worktree needs a Git repository with a commit. Generated branches use `yamare/` by default. Change it in **Settings → Worktrees → Branch prefix**. A new worker starts with **Track in My tasks** selected. Clear it for a one-off assignment. **Send to coordinator** asks the model to launch the worker. Confirm the actual model and worker in the resulting thread.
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

Yamare checks tracked worker launches through `delegate_task` against your requested provider, model and workspace. A mismatch blocks the launch. If a recorded worker differs from the request, you'll see a warning on the task. This check covers tracked assignments in Yamare. It cannot stop a model from using other tools allowed by its permissions. A separate worktree isolates file edits and still has access to your machine within the agent’s permissions.

### Track a group of workers

Open **Worker tasks** and choose **Track workers…**. Use the filters first to narrow the list. Review the selected workers, uncheck any you want to leave out, then choose **Save to My tasks**. The batch includes only new workers with a verifiable conversation in this project. A worker already linked as an author or reviewer is skipped.

A batch saves the conversation link, title and available result for each selected worker. It leaves space for your own notes. Results from active assignments appear when the worker finishes, even after you restart Yamare or replace the coordinator. An interrupted or empty result goes to **Needs You**. The action never repeats a request or sends a message.

## Check in or hand work over

**Check in** prepares a status request from the matching workers’ names, statuses and links. Filter by text or status to narrow the list. Review or edit the request before sending. The coordinator is asked to report decisions, evidence and unresolved work using read-only tools. Tool permissions come from the conversation’s [permission mode](permission-modes.md).

**Copy checkpoint** copies matching records as Markdown. Treat it as sensitive, especially when it includes owner notes.

To replace a long-running coordinator, open **Project instructions**, choose **New conversation**, pick a model and create the replacement. Under **My tasks**, optionally filter the list, choose **Prepare handoff**, check the matching records to share, inspect the message, redact anything private and choose **Send handoff**. A replacement gets shared project context and the handoff you select. Earlier conversations remain in Threads. Return to one by selecting it as coordinator again.

## What persists

Project instructions, documents, roles, tasks, decisions and evidence live in the environment hosting the project. Project agents receive shared instructions and knowledge, including delegated children. A text file is a snapshot. Replace it when its source changes. The project allows 16,000 instruction characters, up to 50 documents totaling 40,000 characters, 20 bots and 500 personal tasks.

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
