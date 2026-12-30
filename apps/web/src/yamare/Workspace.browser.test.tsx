import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, NodeId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ProjectSpaceTask } from "@t3tools/contracts/projectSpace";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { useState } from "react";

import "~/index.css";
import { DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { ConfirmDialogHost } from "~/components/ConfirmDialogHost";
import { useComposerDraftStore } from "~/composerDraftStore";
import { act, render } from "../../test/render";
import { beginConversationLaunch } from "./conversationLaunch";
import { EditorDialog } from "./EditorDialog";
import { sameBot, sameProjectSettings, sameWorkerPreset } from "./editorSnapshot";
import { resolveRoleModel, modelLabel } from "./ModelField";
import { AssigneeField } from "./WorkerPresetPicker";
import { workerPermissions, workerModesAvailable } from "./WorkerAccess";
import { hasUnsavedSettings, writeRolePermissions } from "./roleSettings";
import { BatchForm } from "./BatchForm";
import { CaptureForm } from "./CaptureWorkers";
import { HandoffForm } from "./HandoffForm";
import { createTaskListView, TaskList } from "./TaskList";
import {
  beginTaskSave,
  followProjectTasks,
  markTaskEdited,
  openIndexedTask,
  revealWorkspaceChat,
  selectWorkspace,
  setTaskEditor,
  showAllTasks,
  showTaskDock,
  showWorkspaceDialog,
  startDelegation,
  useWorkspace,
  type AssignmentChoice,
} from "./workspace";

const ref = scopeProjectRef(EnvironmentId.make("desk"), ProjectId.make("project"));
const date = "2026-01-21T07:00:00Z";
const task = (id: string, title: string, description: string): ProjectSpaceTask => ({
  id,
  title,
  description,
  createdAt: date,
  updatedAt: date,
  status: "To Verify",
  threadId: null,
});
const button = (name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

it("keeps a project draft on Escape or an accidental close until discard is explicit", async () => {
  let closed = 0;
  const panel = (busy: boolean, dirty: boolean) => (
    <EditorDialog
      busy={busy}
      dirty={dirty}
      close={() => {
        closed++;
      }}
    >
      <DialogHeader>
        <DialogTitle>Project</DialogTitle>
      </DialogHeader>
      <textarea aria-label="Draft" />
    </EditorDialog>
  );
  await using screen = await render(panel(false, true), { router: false });
  const editor = page.getByRole("textbox", { name: "Draft" });
  await userEvent.fill(editor, "Keep this text");
  await userEvent.keyboard("{Escape}");
  await userEvent.click(button("Keep editing"));
  await expect.element(editor).toHaveValue("Keep this text");
  expect(closed).toBe(0);
  await screen.rerender(panel(true, true));
  await userEvent.keyboard("{Escape}");
  await expect.element(button("Close")).not.toBeInTheDocument();
  expect(closed).toBe(0);
  await screen.rerender(panel(false, true));
  await userEvent.click(button("Close"));
  await userEvent.click(button("Discard changes"));
  expect(closed).toBe(1);
});

it("allows unrelated updates while preserving conflicts in project settings and bot roles", () => {
  const assistant = {
    threadId: ThreadId.make("bot"),
    name: "Guide",
    color: "blue",
    instructions: "Bot",
  };
  const base = {
    projectId: ref.projectId,
    revision: 1,
    updatedAt: null,
    coordinatorThreadId: ThreadId.make("manager"),
    instructions: "Shared",
    coordinatorInstructions: "Lead",
    knowledge: [{ id: "doc", title: "Notes", text: "A" }],
    assistants: [assistant],
    tasks: [],
  };
  const changed = { ...base, revision: 2, tasks: [task("next", "Later", "note")] };
  expect(sameProjectSettings(base, changed)).toBe(true);
  expect(sameProjectSettings(base, { ...changed, coordinatorInstructions: "Edited" })).toBe(false);
  expect(sameProjectSettings(base, { ...changed, coordinatorThreadId: null })).toBe(false);
  expect(
    sameProjectSettings(base, {
      ...changed,
      knowledge: [{ id: "doc", title: "Notes", text: "Edited" }],
    }),
  ).toBe(false);
  expect(sameBot(base, changed, assistant.threadId)).toBe(true);
  const preset = {
    id: "audit",
    name: "Guide",
    instructions: "Scope",
    instanceId: ProviderInstanceId.make("account"),
    model: "review",
    isolation: "shared" as const,
  };
  const withRole = { ...base, workerPresets: [preset] };
  expect(sameWorkerPreset(withRole, { ...changed, workerPresets: [preset] }, preset.id)).toBe(true);
  expect(sameWorkerPreset(withRole, changed, preset.id)).toBe(false);
  expect(
    sameWorkerPreset(
      withRole,
      { ...changed, workerPresets: [{ ...preset, runtimeMode: "approval-required" }] },
      preset.id,
    ),
  ).toBe(false);
  expect(
    sameWorkerPreset(
      withRole,
      { ...changed, workerPresets: [{ ...preset, instructions: "New" }] },
      preset.id,
    ),
  ).toBe(false);
  expect(sameBot(base, { ...changed, assistants: [] }, assistant.threadId)).toBe(false);
  expect(
    sameBot(
      base,
      { ...changed, assistants: [{ ...assistant, name: "New name" }] },
      assistant.threadId,
    ),
  ).toBe(false);
});

it("shares only the checked checkpoints and lets the owner redact the handoff", async () => {
  const sent: string[] = [];
  let cancelled = false;
  await using _screen = await render(
    <HandoffForm
      environmentId={ref.environmentId}
      entries={[
        task("one", "Choose the platform", "Ship on macOS first"),
        task("two", "Keep private", "Private notes stay here"),
      ]}
      busy={false}
      disabled={false}
      notice={null}
      close={() => {
        cancelled = true;
      }}
      send={(text) => sent.push(text)}
    />,
    { router: false },
  );
  await expect.element(button("Send handoff")).toBeDisabled();
  await userEvent.click(page.getByRole("checkbox", { name: "Choose the platform" }));
  const message = page.getByRole("textbox", { name: "Handoff message" });
  await expect.element(message).toBeVisible();
  expect(message.element().getAttribute("readonly")).not.toBeNull();
  const field = message.element();
  if (!(field instanceof HTMLTextAreaElement)) throw new Error("Missing the handoff text");
  const value = field.value;
  expect(value).toContain("Ship on macOS first");
  expect(value).not.toContain("Private notes");
  await userEvent.click(button("Edit message"));
  await userEvent.fill(message, "Owner-approved handoff");
  await userEvent.click(button("Cancel"));
  expect(cancelled).toBe(true);
  expect(sent).toEqual([]);
  await userEvent.click(button("Send handoff"));
  expect(sent).toEqual(["Owner-approved handoff"]);
});

it("keeps decisions visible and completed items closed until explicitly opened", async () => {
  const opened: string[] = [];
  await using _screen = await render(
    <TaskList
      view={createTaskListView()}
      projectName="Site"
      tasks={[
        { ...task("one", "Launch", "Released"), status: "Done" },
        { ...task("two", "Choose region", "Waiting"), status: "Needs You" },
      ]}
      onEdit={(row) => opened.push(row.id)}
      renderDetails={() => null}
    />,
    { router: false },
  );
  await expect.element(button(/Choose region/)).toBeVisible();
  await expect.element(button(/Launch/)).not.toBeInTheDocument();
  await userEvent.click(button(/^Done/));
  await userEvent.click(button(/Launch/));
  expect(opened).toEqual(["one"]);
});

it("reuses incomplete launches only for the same project, revision, role and selected model", () => {
  const model = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "sonnet" };
  const start = () => beginConversationLaunch(ref, 7, "assistant", "Reviewer", model);
  const a = start();
  const b = start();
  expect(b.threadId).toBe(a.threadId);
  expect(b.commandId).toBe(a.commandId);
  const c = beginConversationLaunch(ref, 7, "coordinator", "Reviewer", model);
  expect(c.threadId).not.toBe(a.threadId);
  const d = beginConversationLaunch(ref, 7, "assistant", "Reviewer", { ...model, model: "other" });
  expect(d.threadId).not.toBe(a.threadId);
  a.finish();
  expect(
    beginConversationLaunch(ref, 7, "assistant", "Reviewer", { ...model, model: "other" }).threadId,
  ).toBe(d.threadId);
  c.finish();
  d.finish();
  const done = start();
  expect(done.threadId).not.toBe(a.threadId);
  done.finish();
  const full = beginConversationLaunch(ref, 7, "assistant", "Guide", model, "full-access");
  const supervised = beginConversationLaunch(
    ref,
    7,
    "assistant",
    "Guide",
    model,
    "approval-required",
  );
  expect(full.threadId).not.toBe(supervised.threadId);
  full.finish();
  supervised.finish();
});

it("searches completed evidence and scopes an action to the matching rows", async () => {
  let selected: readonly string[] = [];
  await using _screen = await render(
    <TaskList
      view={createTaskListView()}
      projectName="Site"
      tasks={[
        {
          ...task("one", "Launch", ""),
          status: "Done",
          review: { text: "Passed on Safari", partial: false, recordedAt: date },
        },
        { ...task("two", "Choose region", "Waiting"), status: "Needs You" },
      ]}
      onEdit={() => {}}
      renderDetails={() => null}
      renderActions={(matching) => (
        <button
          type="button"
          onClick={() => {
            selected = matching.map((row) => row.id);
          }}
        >
          Capture
        </button>
      )}
    />,
    { router: false },
  );
  await userEvent.click(button("Filter tasks"));
  const find = page.getByRole("searchbox", { name: "Find tasks" });
  await userEvent.fill(find, "safari");
  await expect.element(button(/Launch/)).toBeVisible();
  await expect.element(button(/Choose region/)).not.toBeInTheDocument();
  await userEvent.click(button("Capture"));
  expect(selected).toEqual(["one"]);
  await userEvent.fill(find, "");
  await userEvent.selectOptions(
    page.getByRole("combobox", { name: "Filter by status" }),
    "Needs You",
  );
  await userEvent.click(button("Capture"));
  expect(selected).toEqual(["two"]);
  await userEvent.click(button("Clear filters"));
  await expect.element(button(/Launch/)).not.toBeInTheDocument();
  await userEvent.click(button("Capture"));
  expect(selected).toEqual(["one", "two"]);
});

it("preserves an owner search across editors and keeps the worker tab and other projects separate", async () => {
  const mine = createTaskListView();
  const list = (view: ReturnType<typeof createTaskListView>) => (
    <TaskList
      view={view}
      projectName="Site"
      tasks={[task("one", "Review the plan", ""), task("two", "Check release", "")]}
      renderDetails={() => null}
      onEdit={() => {}}
      renderActions={(matches) => <span>{matches.map((item) => item.id).join(",")}</span>}
    />
  );
  await using screen = await render(list(mine), { router: false });
  await userEvent.click(button("Filter tasks"));
  const find = page.getByRole("searchbox", { name: "Find tasks" });
  await userEvent.fill(find, "plan");
  await screen.rerender(<div>Edit task</div>);
  await screen.rerender(list(createTaskListView()));
  await expect.element(find).not.toBeInTheDocument();
  await expect.element(page.getByText("one,two", { exact: true })).toBeVisible();
  await screen.rerender(list(mine));
  await expect.element(find).toHaveValue("plan");
  await expect.element(button(/Check release/)).not.toBeInTheDocument();
  await expect.element(page.getByText("one", { exact: true })).toBeVisible();
});

it("saves only the chosen workers and disables batch actions beyond capacity or after another edit", async () => {
  const selected: string[] = [];
  let cancelled = false;
  const workers = ["Release readiness", "Audience"].map((title) => ({
    title,
    model: "Sonnet",
    status: "Done" as const,
    threadId: ThreadId.make(title),
    capture: { parentThreadId: ThreadId.make("lead"), subagentId: NodeId.make(title + "-node") },
  }));
  const view = (stale: boolean) => (
    <CaptureForm
      workers={workers}
      remaining={1}
      stale={stale}
      disabled={false}
      busy={false}
      error={null}
      close={() => {
        cancelled = true;
      }}
      accept={(entries) => selected.push(...entries.map((worker) => worker.title))}
    />
  );
  await using screen = await render(view(false), { router: false });
  const save = button("Save to My tasks");
  await expect.element(save).toBeDisabled();
  await expect.element(page.getByRole("alert")).toBeVisible();
  await userEvent.click(button("Clear selection"));
  await expect.element(save).toBeDisabled();
  await userEvent.click(page.getByRole("checkbox", { name: "Audience" }));
  await expect.element(save).toBeEnabled();
  await userEvent.click(button("Cancel"));
  expect(cancelled).toBe(true);
  expect(selected).toEqual([]);
  await screen.rerender(view(true));
  await expect.element(save).toBeDisabled();
  await screen.rerender(view(false));
  await userEvent.click(save);
  expect(selected).toEqual(["Audience"]);
});

it("reviews private copies and requires the chosen model for each parallel worker", async () => {
  const local = ProviderInstanceId.make("local");
  const remote = ProviderInstanceId.make("another");
  const saved = [
    { ...task("first", "Check the pilot", "Private notes"), status: "To Do" as const },
    { ...task("second", "Review risks", "Read the brief"), status: "Idea" as const },
    { ...task("third", "Later", "Keep private"), status: "Idea" as const },
    task("fourth", "Already finished", "Not ready"),
  ];
  const models = [
    { instanceId: local, displayName: "Provider A", models: [{ slug: "alpha", name: "Alpha" }] },
    { instanceId: remote, displayName: "Provider B", models: [{ slug: "beta", name: "Beta" }] },
  ];
  const sent: unknown[] = [];
  const view = (online: boolean, busy = false) => (
    <BatchForm
      entries={saved}
      models={online ? models : models.slice(0, 1)}
      messageId="group"
      suggested={{ instanceId: local, model: "alpha" }}
      busy={busy}
      disabled={false}
      close={() => {}}
      notice={null}
      send={(records) =>
        sent.push(records.map(({ task, assignment }) => ({ id: task.id, ...assignment })))
      }
    />
  );
  await using screen = await render(view(true), { router: false });
  const send = button(/^Send to coordinator/);
  const check = (name: string) => page.getByRole("checkbox", { name, exact: true });
  await expect.element(send).toBeDisabled();
  await expect.element(check("Already finished")).not.toBeInTheDocument();
  await userEvent.click(check("Review risks"));
  await userEvent.click(check("Check the pilot"));
  const one = page.getByRole("group", { name: "Check the pilot" });
  const two = page.getByRole("group", { name: "Review risks" });
  await expect
    .element(one.getByRole("textbox", { name: "Instructions for the worker" }))
    .toHaveValue("");
  await expect
    .element(two.getByRole("textbox", { name: "Instructions for the worker" }))
    .toHaveValue("");
  await userEvent.click(two.getByRole("button", { name: "Include task notes" }));
  await expect
    .element(two.getByRole("textbox", { name: "Instructions for the worker" }))
    .toHaveValue("Read the brief");
  await userEvent.fill(one.getByRole("textbox", { name: "Task title" }), "Public title");
  await userEvent.fill(
    one.getByRole("textbox", { name: "Instructions for the worker" }),
    "Check only public material",
  );
  await userEvent.click(one.getByRole("checkbox", { name: "Use a separate Git worktree" }));
  await userEvent.selectOptions(
    two.getByRole("combobox", { name: "Worker model" }),
    JSON.stringify([remote, "beta"]),
  );
  await expect.element(send).toBeEnabled();
  await screen.rerender(view(false));
  await expect.element(send).toBeDisabled();
  await screen.rerender(view(true, true));
  await expect.element(button(/^Working/)).toBeDisabled();
  await screen.rerender(view(true));
  await userEvent.click(check("Check the pilot"));
  await userEvent.click(check("Check the pilot"));
  await userEvent.click(send);
  expect(sent).toEqual([
    [
      {
        id: "first",
        title: "Public title",
        description: "Check only public material",
        instanceId: local,
        model: "alpha",
        isolation: "shared",
      },
      {
        id: "second",
        title: "Review risks",
        description: "Read the brief",
        instanceId: remote,
        model: "beta",
        isolation: "worktree",
      },
    ],
  ]);
  expect(saved[0]?.description).toBe("Private notes");
});

it("applies a worker preset to one assignment and blocks an unavailable preset model", async () => {
  const local = ProviderInstanceId.make("available");
  const saved = ProviderInstanceId.make("saved");
  const records = [{ ...task("id", "Audit", "Private note"), status: "To Do" as const }];
  const preset = {
    id: "audit",
    name: "Audit role",
    instructions: "Cite sources.",
    instanceId: saved,
    model: "chosen",
    isolation: "shared" as const,
  };
  const models = [
    { instanceId: local, displayName: "A", models: [{ slug: "alpha", name: "Alpha" }] },
    { instanceId: saved, displayName: "B", models: [{ slug: "chosen", name: "Chosen" }] },
  ];
  const events: unknown[] = [];
  const view = (online: boolean) => (
    <BatchForm
      entries={records}
      presets={[preset]}
      messageId="group"
      models={online ? models : models.slice(0, 1)}
      suggested={{ instanceId: local, model: "alpha" }}
      busy={false}
      disabled={false}
      close={() => {}}
      notice={null}
      send={(items) => events.push(items[0]?.assignment)}
    />
  );
  await using screen = await render(view(true), { router: false });
  await userEvent.click(page.getByRole("checkbox", { name: "Audit" }));
  const setup = page.getByRole("combobox", { name: "Worker preset" });
  const model = page.getByRole("combobox", { name: "Worker model" });
  const isolated = page.getByRole("checkbox", { name: "Use a separate Git worktree" });
  const send = button(/^Send to coordinator/);
  await userEvent.selectOptions(setup, "audit");
  await expect.element(model).toHaveValue(JSON.stringify([saved, "chosen"]));
  await expect.element(isolated).not.toBeChecked();
  await expect.element(page.getByText("Cite sources.")).toBeVisible();
  await screen.rerender(view(false));
  await expect.element(send).toBeDisabled();
  await expect.element(model).toHaveValue("");
  await screen.rerender(view(true));
  await userEvent.selectOptions(setup, "");
  await expect.element(model).toHaveValue(JSON.stringify([local, "alpha"]));
  await expect.element(isolated).toBeChecked();
  await userEvent.selectOptions(setup, "audit");
  await userEvent.click(send);
  expect(events).toEqual([
    {
      title: "Audit",
      description: "Cite sources.\n\nAudit",
      instanceId: saved,
      model: "chosen",
      isolation: "shared",
    },
  ]);
});

function openDraft() {
  const initial = {
    projectId: ref.projectId,
    revision: 1,
    updatedAt: null,
    coordinatorThreadId: ThreadId.make("manager"),
    assistants: [],
    tasks: [],
    knowledge: [],
    instructions: "Private context stays in memory",
  };
  startDelegation(ref, initial);
  const dock = useWorkspace.getState().dock;
  if (!dock?.editor) throw new Error("Missing delegation form");
  return { dock, initial };
}

it("routes the overview to the chosen computer and ignores late loads after leaving", () => {
  const { initial } = openDraft();
  const target = scopeProjectRef(EnvironmentId.make("other-computer"), ref.projectId);
  const workspace = { ...initial, tasks: [task("one", "Choose time", "Keep this private")] };
  showAllTasks(ref, "mine");
  const overview = useWorkspace.getState().dock;
  if (!overview?.all) throw new Error("Missing overview");
  followProjectTasks(target);
  expect(useWorkspace.getState().dock).toBe(overview);
  expect(openIndexedTask(overview, target, workspace, "missing")).toBe(false);
  expect(openIndexedTask(overview, target, workspace, "one")).toBe(true);
  const editing = useWorkspace.getState().dock;
  if (!editing?.editor) throw new Error("Missing owner record");
  expect(editing.ref).toEqual(target);
  expect(editing.editor.intent).toEqual({ kind: "mine", task: workspace.tasks[0] });
  expect(JSON.stringify(localStorage)).not.toContain("Keep this private");
  setTaskEditor(editing, null, workspace);
  expect(useWorkspace.getState().dock).toEqual({ ref: target, tab: "mine", all: true });
  expect(openIndexedTask(overview, target, workspace, "one")).toBe(false);
  showTaskDock(null);
});

async function setViewport(width: number) {
  const previous = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(width, 800);
  return { [Symbol.asyncDispose]: () => page.viewport(previous.width, previous.height) };
}

it("keeps a task draft scoped to its project until discard is confirmed", async () => {
  await using _wide = await setViewport(1280);
  await using _screen = await render(<ConfirmDialogHost />, { router: false });
  const other = scopeProjectRef(EnvironmentId.make("remote"), ref.projectId);
  const { dock } = openDraft();
  let selected = false;
  markTaskEdited(dock, "Discard unsaved task changes?");
  const leave = () =>
    selectWorkspace(other, () => {
      selected = true;
    });
  await act(leave);
  await expect.element(button("Cancel")).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect.element(button("Cancel")).not.toBeInTheDocument();
  expect(selected).toBe(false);
  expect(useWorkspace.getState().dock).toBe(dock);
  expect(useWorkspace.getState().dialog).toBeNull();
  await act(leave);
  await userEvent.click(button("Confirm"));
  expect(selected).toBe(true);
  expect(useWorkspace.getState().dock).toEqual({ ref: other, tab: "workers" });
  expect(useWorkspace.getState().dialog).toEqual({ kind: "open", ref: other });
  expect(JSON.stringify(localStorage)).not.toContain("Private context stays in memory");
  showWorkspaceDialog(null);
  showTaskDock(null);
});

it("reveals the requested chat on narrow screens only after the user releases the task draft", async () => {
  await using _narrow = await setViewport(884);
  await using _screen = await render(<ConfirmDialogHost />, { router: false });
  const { dock } = openDraft();
  markTaskEdited(dock, "Discard unsaved task changes?");
  let opened = 0;
  const open = () => {
    opened++;
  };
  await act(() => {
    void revealWorkspaceChat(open);
  });
  await userEvent.click(button("Cancel"));
  expect(opened).toBe(0);
  expect(useWorkspace.getState().dock).toBe(dock);
  await act(() => {
    void revealWorkspaceChat(open);
  });
  await userEvent.click(button("Confirm"));
  expect(opened).toBe(1);
  expect(useWorkspace.getState().dock).toBeNull();
  showTaskDock(ref);
  selectWorkspace(ref, open);
  expect(opened).toBe(2);
  expect(useWorkspace.getState().dock).toBeNull();
  showWorkspaceDialog(null);
});

it("keeps navigation and late saves from closing another project's form", () => {
  const other = scopeProjectRef(ref.environmentId, ProjectId.make("other"));
  const { dock, initial } = openDraft();
  const finish = beginTaskSave();
  showTaskDock(null);
  followProjectTasks(other);
  expect(useWorkspace.getState().dock).toBe(dock);
  finish();
  followProjectTasks(other);
  const moved = useWorkspace.getState().dock;
  expect(moved).toEqual({ ref: other, tab: "workers" });
  setTaskEditor(dock, null, initial);
  startDelegation(other, initial);
  expect(useWorkspace.getState().dock).toBe(moved);
  showTaskDock(null);
  followProjectTasks(ref);
  expect(useWorkspace.getState().dock).toBeNull();
});

it("separates a same-named bot and worker with one assignment field", async () => {
  const instanceId = ProviderInstanceId.make("account");
  const bot = {
    threadId: ThreadId.make("same"),
    name: "Reviewer",
    instructions: "Bot-only rules",
    color: "ink",
  };
  const preset = {
    id: "same",
    name: "Reviewer",
    instructions: "Fresh reviewer",
    model: "review",
    instanceId,
    isolation: "worktree" as const,
  };
  function Form() {
    const [choice, choose] = useState<AssignmentChoice>();
    return <AssigneeField choice={choice} choose={choose} assistants={[bot]} presets={[preset]} />;
  }
  await using _screen = await render(<Form />, { router: false });
  const field = page.getByRole("combobox", { name: "Assign to" });
  await expect.element(field).toHaveValue("");
  await userEvent.selectOptions(field, "preset:same");
  await expect.element(field).toHaveValue("preset:same");
  await expect.element(page.getByText("Fresh reviewer")).toBeVisible();
  await userEvent.selectOptions(field, "bot:same");
  await expect.element(page.getByText("Fresh reviewer")).not.toBeInTheDocument();
  await expect.element(page.getByText("Bot-only rules")).not.toBeInTheDocument();
  await expect.element(page.getByText(/Continues this bot/)).toBeVisible();
  await userEvent.selectOptions(field, "");
  await expect.element(page.getByText(/Starts a fresh conversation/)).toBeVisible();
});

it("respects the coordinator account, keeps missing models unavailable and honors the permissions ceiling", () => {
  const a = ProviderInstanceId.make("primary");
  const b = ProviderInstanceId.make("other");
  const entries = [
    { instanceId: a, displayName: "A", models: [{ slug: "alpha", name: "A model" }] },
    {
      instanceId: b,
      displayName: "Other account",
      models: [{ slug: "beta", name: "Beta" }],
      snapshot: { supportedRuntimeModes: ["approval-required", "full-access"] as const },
    },
  ];
  const coordinator = { instanceId: b, model: "beta" };
  const defaults = { instanceId: a, model: "alpha" };
  expect(resolveRoleModel(entries, coordinator, defaults)).toEqual(coordinator);
  expect(resolveRoleModel(entries, undefined, defaults)).toEqual(defaults);
  expect(resolveRoleModel(entries, null, defaults)).toBeNull();
  expect(resolveRoleModel(entries.slice(0, 1), coordinator, defaults)).toBeNull();
  expect(resolveRoleModel(entries, { ...coordinator, model: "unavailable" }, defaults)).toBeNull();
  expect(modelLabel(entries, coordinator)).toBe("Other account · Beta");
  const limits = {
    coordinator: { runtimeMode: "auto-accept-edits" as const, interactionMode: "default" as const },
    policy: undefined,
  };
  expect(workerPermissions(limits, entries, coordinator)).toEqual(["approval-required"]);
  expect(workerModesAvailable({ runtimeMode: "full-access" }, limits, entries, coordinator)).toBe(
    false,
  );
  expect(
    workerModesAvailable({ runtimeMode: "auto-accept-edits" }, limits, entries, coordinator),
  ).toBe(false);
  expect(
    workerModesAvailable({ runtimeMode: "approval-required" }, limits, entries, coordinator),
  ).toBe(true);
  expect(workerModesAvailable({ interactionMode: "plan" }, undefined, entries, coordinator)).toBe(
    false,
  );
  expect(workerModesAvailable({}, undefined, entries, coordinator)).toBe(true);
});

it("blocks an old permission or provider during project sends and never drops an overlapping draft", async () => {
  const instanceId = ProviderInstanceId.make("primary");
  const saved = {
    runtimeMode: "full-access" as const,
    interactionMode: "default" as const,
    modelSelection: { instanceId, model: "alpha" },
  };
  const draft = {
    activeProvider: null,
    modelSelectionByProvider: {},
    runtimeMode: null,
    interactionMode: null,
  };
  expect(hasUnsavedSettings(saved, draft)).toBe(false);
  expect(hasUnsavedSettings(saved, { ...draft, runtimeMode: "approval-required" })).toBe(true);
  expect(hasUnsavedSettings(saved, { ...draft, interactionMode: "plan" })).toBe(true);
  const other = ProviderInstanceId.make("other");
  expect(
    hasUnsavedSettings(saved, {
      ...draft,
      modelSelectionExplicit: true,
      activeProvider: other,
      modelSelectionByProvider: { [other]: { instanceId: other, model: "alpha" } },
    }),
  ).toBe(true);
  const store = useComposerDraftStore.getState();
  const target = scopeThreadRef(ref.environmentId, ThreadId.make("role-approval-test"));
  store.setPrompt(target, "Keep this unsent text");
  store.setRuntimeMode(target, "auto-accept-edits");
  const pending = Promise.withResolvers<boolean>();
  const calls: string[] = [];
  const first = writeRolePermissions(target, "auto-accept-edits", async () => {
    calls.push("first");
    return pending.promise;
  });
  store.setRuntimeMode(target, "approval-required");
  const last = writeRolePermissions(target, "approval-required", async () => {
    calls.push("last");
    return false;
  });
  expect(calls).toEqual(["first"]);
  pending.resolve(true);
  await Promise.all([first, last]);
  expect(calls).toEqual(["first", "last"]);
  expect(store.getComposerDraft(target)?.runtimeMode).toBe("approval-required");
  await writeRolePermissions(target, "approval-required", async () => true);
  expect(store.getComposerDraft(target)?.runtimeMode).toBeNull();
  expect(store.getComposerDraft(target)?.prompt).toBe("Keep this unsent text");
  store.setPrompt(target, "");
});

it("carries a preset's permissions to one worker and refuses an incompatible coordinator", async () => {
  const instanceId = ProviderInstanceId.make("claudeAgent");
  const preset = {
    id: "preset",
    name: "Read",
    instanceId,
    model: "sonnet",
    instructions: "Keep shared files intact",
    isolation: "shared" as const,
    runtimeMode: "auto-accept-edits" as const,
    interactionMode: "plan" as const,
  };
  const entries = [{ ...task("a", "One", "Private"), status: "To Do" as const }];
  const events: unknown[] = [];
  const view = (limited: boolean) => (
    <BatchForm
      entries={entries}
      models={[{ instanceId, displayName: "Claude", models: [{ slug: "sonnet", name: "Sonnet" }] }]}
      messageId="message"
      presets={[preset]}
      suggested={preset}
      busy={false}
      disabled={false}
      close={() => {}}
      notice={null}
      send={(items) => events.push(items[0]?.assignment)}
      limits={{
        coordinator: {
          runtimeMode: limited ? "approval-required" : "full-access",
          interactionMode: "default",
        },
        policy: undefined,
      }}
    />
  );
  await using screen = await render(view(false), { router: false });
  await userEvent.click(page.getByRole("checkbox", { name: "One" }));
  await userEvent.selectOptions(page.getByRole("combobox", { name: "Worker preset" }), "preset");
  const send = button(/^Send to coordinator/);
  await expect.element(send).toBeEnabled();
  await screen.rerender(view(true));
  await expect.element(send).toBeDisabled();
  await userEvent.click(page.getByText("Permissions", { exact: true }));
  await userEvent.selectOptions(
    page.getByRole("combobox", { name: "Worker permissions" }),
    "approval-required",
  );
  await expect.element(send).toBeEnabled();
  await userEvent.click(send);
  expect(events).toEqual([
    {
      title: "One",
      description: "Keep shared files intact\n\nOne",
      instanceId,
      model: "sonnet",
      isolation: "shared",
      runtimeMode: "approval-required",
      interactionMode: "plan",
    },
  ]);
});
