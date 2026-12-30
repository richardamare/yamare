import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, NodeId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ProjectSpaceTask } from "@t3tools/contracts/projectSpace";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { ConfirmDialogHost } from "~/components/ConfirmDialogHost";
import { act, render } from "../../test/render";
import { beginConversationLaunch } from "./conversationLaunch";
import { CaptureForm } from "./CaptureWorkers";
import { HandoffForm } from "./HandoffForm";
import { TaskList } from "./TaskList";
import {
  beginTaskSave,
  followProjectTasks,
  markTaskEdited,
  selectWorkspace,
  setTaskEditor,
  showTaskDock,
  showWorkspaceDialog,
  startDelegation,
  useWorkspace,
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
});

it("searches completed evidence and scopes an action to the matching rows", async () => {
  let selected: readonly string[] = [];
  await using _screen = await render(
    <TaskList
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

it("keeps a task draft scoped to its project until discard is confirmed", async () => {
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
