// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console, effecttsgo/global-timers -- standalone script with no Effect runtime: spawns the packaged app, prints progress, uses plain deadlines
// Exercise the packaged app in a disposable home. The Yamare path starts empty and never
// signs in or sends a prompt. The earlier synthetic fixture remains available separately.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import * as NodeUtil from "node:util";
import { chromium, type Browser } from "playwright-core";

// A snapshot from an older build on purpose: the packaged server must migrate it forward, as it
// does for every upgrading user. It holds one project and two threads, nothing else.
const FIXTURE_DB = NodePath.join(import.meta.dirname, "fixtures/desktop-launch/statev2.sqlite");
const THREAD_TITLE = "Release launch check";
const THREAD_MESSAGE = "The release opens and shows this thread.";
const STEP_TIMEOUT_MS = 60_000;

const { values } = NodeUtil.parseArgs({
  options: {
    executable: { type: "string" },
    "expected-version": { type: "string" },
    "no-sandbox": { type: "boolean", default: false },
    empty: { type: "boolean", default: false },
    projects: { type: "boolean", default: false },
    // An unpackaged app directory for a plain Electron executable, as PR CI runs it.
    app: { type: "string" },
    "artifacts-dir": { type: "string" },
  },
});
if (values.projects && !values.empty) throw new Error("--projects requires --empty");
const executable = values.executable;
if (!executable)
  throw new Error(
    "Usage: smoke-desktop-app.ts --executable <app> [--app <dir>] [--artifacts-dir <dir>]",
  );
const artifactsDir = NodePath.resolve(values["artifacts-dir"] ?? "desktop-launch-check");

const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-desktop-launch-"));
const t3Home = NodePath.join(home, "t3");
NodeFS.mkdirSync(NodePath.join(t3Home, "userdata"), { recursive: true });
if (!values.empty)
  NodeFS.copyFileSync(FIXTURE_DB, NodePath.join(t3Home, "userdata/statev2.sqlite"));

// Packaged builds turn off Electron's Node inspector fuse, so Playwright's `_electron.launch`
// (which attaches through `--inspect`) never connects. Chromium's DevTools port still works.
const waitForDevToolsEndpoint = (child: NodeChildProcess.ChildProcess) =>
  new Promise<string>((resolve, reject) => {
    let output = "";
    const onData = (chunk: Buffer) => {
      process.stderr.write(chunk);
      output += chunk.toString();
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(output);
      if (match?.[1]) {
        clearTimeout(timer);
        child.off("exit", onExit);
        resolve(match[1]);
      }
    };
    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      clearTimeout(timer);
      reject(new Error(`The app exited (code ${code}, signal ${signal}) before DevTools opened.`));
    };
    const onError = (error: Error) => {
      clearTimeout(timer);
      child.off("exit", onExit);
      reject(error);
    };
    const timer = setTimeout(() => {
      child.off("exit", onExit);
      reject(new Error(`DevTools did not open within ${STEP_TIMEOUT_MS}ms.`));
    }, STEP_TIMEOUT_MS);
    child.stderr?.on("data", onData);
    child.once("exit", onExit);
    child.once("error", onError);
  });

let step = "launching the app";
let child: NodeChildProcess.ChildProcess | undefined;
let browser: Browser | undefined;
try {
  child = NodeChildProcess.spawn(
    executable,
    [
      ...(values.app ? [NodePath.resolve(values.app)] : []),
      // Linux CI runners do not allow the Chromium sandbox's user namespaces.
      ...(values["no-sandbox"] ? ["--no-sandbox"] : []),
      "--remote-debugging-port=0",
    ],
    {
      stdio: ["ignore", "inherit", "pipe"],
      // Keep the OS account intact. The smoke flag redirects the app and Electron state
      // to the temporary home. A local profile needs no Keychain access.
      env: {
        ...process.env,
        XDG_CONFIG_HOME: NodePath.join(home, ".config"),
        XDG_DATA_HOME: NodePath.join(home, ".local/share"),
        T3CODE_HOME: t3Home,
        YAMARE_SMOKE_TEST: "true",
        T3CODE_TELEMETRY_ENABLED: "false",
        T3CODE_DISABLE_AUTO_UPDATE: "true",
      },
    },
  );
  const endpoint = await waitForDevToolsEndpoint(child);
  browser = await chromium.connectOverCDP(endpoint, { timeout: STEP_TIMEOUT_MS });
  // A backend that never starts leaves no window, or only the "could not start" window, so the
  // thread wait below fails either way and its screenshot shows the startup error.
  step = "waiting for the first window";
  const context = browser.contexts()[0];
  if (!context) throw new Error("The app exposed no browser context over DevTools.");
  const page =
    context.pages()[0] ?? (await context.waitForEvent("page", { timeout: STEP_TIMEOUT_MS }));
  try {
    step = "checking the desktop identity";
    const brand = await page.evaluate("window.desktopBridge.getAppBranding().baseName");
    if (brand !== "Yamare") throw new Error("Unexpected desktop branding");
    const expectedVersion = values["expected-version"];
    if (expectedVersion) {
      const actual = await page.evaluate("window.desktopBridge.getAppBranding().displayName");
      const preview = expectedVersion.includes("-preview.");
      const expected = preview ? "Yamare (Preview)" : "Yamare";
      if (actual !== expected) throw new Error(`Expected ${expected}, got ${actual}`);
      const update = await page.evaluate<{ currentVersion: string; enabled: boolean }>(
        "window.desktopBridge.getUpdateState()",
      );
      if (update.currentVersion !== expectedVersion || (preview && update.enabled)) {
        throw new Error(`Unexpected desktop version or preview feed for ${expectedVersion}`);
      }
    }
    if (values.empty) {
      step = "opening an empty Yamare profile";
      await page
        .locator('[role="main"] h1, [data-sidebar="sidebar"], [data-yamare-welcome]')
        .first()
        .waitFor({ timeout: STEP_TIMEOUT_MS });
      if ((await page.locator("li[data-thread-item]").count()) !== 0) {
        throw new Error("An empty Yamare profile unexpectedly contains threads");
      }
      if (values.projects) {
        // A regular project must also work on clean runners with no provider installed.
        const button = (name: string) => page.getByRole("button", { name, exact: true });
        const timeout = { timeout: STEP_TIMEOUT_MS };
        step = "finishing setup without importing sessions";
        const start = page
          .getByRole("button", { name: /^(Start|Start without an agent)$/ })
          .first();
        const create = button("Create a project");
        await start.or(create).first().waitFor(timeout);
        if (!(await create.isVisible())) await start.click(timeout);
        await create.click(timeout);
        step = "adding a local project";
        const project = NodePath.join(home, "workspace");
        NodeFS.mkdirSync(project);
        await page.getByLabel("Project name", { exact: true }).fill("Yamare smoke", timeout);
        await button("Existing folder").click(timeout);
        await page.getByLabel("Project folder", { exact: true }).fill(project, timeout);
        await button("Open project").click(timeout);
        step = "saving instructions and project knowledge";
        const setup = page.getByRole("dialog");
        await setup.getByRole("combobox", { name: "Model", exact: true }).waitFor(timeout);
        if (await setup.getByLabel("Coordinator conversation").count())
          throw new Error("A new project asked the user to select a nonexistent conversation");
        const instructions = page.locator('textarea[aria-label="Project instructions"]');
        const role = page.locator('textarea[aria-label="Coordinator instructions"]');
        await button("Use coordinator template").click(timeout);
        if (
          !(await role.inputValue(timeout)).includes("acceptance criteria") ||
          (await instructions.inputValue(timeout))
        ) {
          throw new Error("The coordinator template must only fill the dedicated role field");
        }
        await instructions.fill("Evidence before completion", timeout);
        await button("Add text").click(timeout);
        await page.getByLabel("Document title").fill("Reference note", timeout);
        await page.getByLabel("Document text").fill("Local and isolated", timeout);
        await page.keyboard.press("Escape");
        await button("Keep editing").click(timeout);
        if ((await page.getByLabel("Document text").inputValue(timeout)) !== "Local and isolated")
          throw new Error("Closing the discard prompt lost a reference draft");
        await button("Start a regular chat").or(button("Save changes")).click(timeout);
        await page.getByRole("dialog").waitFor({ state: "hidden", ...timeout });
        step = "checking that ordinary projects can use tasks without bot setup";
        await button("Set up coordinator").waitFor(timeout);
        if (await button("Bots").count()) throw new Error("An empty Bots section was shown");
        await button("Bots and workers").click(timeout);
        const agents = page.getByRole("dialog");
        await agents.getByRole("button", { name: "New bot", exact: true }).waitFor(timeout);
        await agents.getByRole("button", { name: "New preset", exact: true }).click(timeout);
        await agents.getByLabel("Preset name", { exact: true }).waitFor(timeout);
        await agents.getByRole("button", { name: "Cancel", exact: true }).click(timeout);
        await agents.getByRole("button", { name: "New preset", exact: true }).waitFor(timeout);
        await page.keyboard.press("Escape");
        await agents.waitFor({ state: "hidden", ...timeout });
        step = "creating an owner task without running a provider";
        await button("Tasks").click(timeout);
        await button("My tasks").click(timeout);
        await button("Add a task").click(timeout);
        await page.getByLabel("Task title").fill("Discarded draft", timeout);
        await button("Cancel").click(timeout);
        await button("Add a task").click(timeout);
        if (await page.getByLabel("Task title").inputValue(timeout))
          throw new Error("Cancelling left a saved task draft");
        await page.getByLabel("Task title").fill("Review launch", timeout);
        await button("Save task").click(timeout);
        const dock = page.getByRole("complementary", { name: "Project tasks" });
        await dock.getByText("Review launch", { exact: true }).waitFor(timeout);
        await button("Close tasks").click(timeout);
        step = "reopening the project and reading its saved data";
        await button("Project instructions").click(timeout);
        if ((await instructions.inputValue(timeout)) !== "Evidence before completion") {
          throw new Error("Project instructions were lost");
        }
        if (!(await role.inputValue(timeout)).includes("acceptance criteria"))
          throw new Error("Coordinator instructions were lost");
        await button("Reference note").click(timeout);
        if ((await page.getByLabel("Document text").inputValue(timeout)) !== "Local and isolated") {
          throw new Error("The project reference was lost");
        }
        await page.keyboard.press("Escape");
        await button("Tasks").click(timeout);
        await button("My tasks").click(timeout);
        await dock.getByText("Review launch", { exact: true }).waitFor(timeout);
        console.log("Created and reopened project instructions, knowledge and a task.");
        step = "creating a local repository with an app-authored root commit";
        await button("Close tasks").click(timeout);
        await button("New project").first().click(timeout);
        await page.getByLabel("Project name", { exact: true }).fill("Yamare fresh", timeout);
        await button("New folder").click(timeout);
        await button("Create project").click(timeout);
        await setup.getByRole("combobox", { name: "Model", exact: true }).waitFor(timeout);
        const workspace = NodePath.join(t3Home, "projects", "yamare-fresh");
        const identity = NodeChildProcess.execFileSync(
          "git",
          ["-C", workspace, "log", "-1", "--format=%an %ae %G?"],
          { encoding: "utf8", timeout: 10_000 },
        ).trim();
        if (identity !== "Yamare yamare@localhost N")
          throw new Error("Missing the expected local project scaffold");
        await page.keyboard.press("Escape");
        console.log("Created the local project without asking for Git credentials.");
      }
    } else {
      step = `finding "${THREAD_TITLE}" in the sidebar`;
      const thread = page.locator("li[data-thread-item]", { hasText: THREAD_TITLE });
      await thread.waitFor({ timeout: STEP_TIMEOUT_MS });
      step = "opening the thread";
      await thread.click();
      await page.getByText(THREAD_MESSAGE).waitFor({ timeout: STEP_TIMEOUT_MS });
    }
    if (process.env.YAMARE_CAPTURE_SMOKE === "1") {
      NodeFS.mkdirSync(artifactsDir, { recursive: true });
      await page.screenshot({ path: NodePath.join(artifactsDir, "window.png"), timeout: 10_000 });
    }
  } catch (error) {
    try {
      NodeFS.mkdirSync(artifactsDir, { recursive: true });
      await page.screenshot({ path: NodePath.join(artifactsDir, "window.png"), timeout: 10_000 });
    } catch (artifactError) {
      console.error("Could not save the smoke check screenshot.", artifactError);
    }
    throw error;
  }
  console.log(
    values.empty
      ? "Yamare opened a fresh desktop profile."
      : "Yamare opened the synthetic test thread.",
  );
} catch (error) {
  console.error(`Desktop launch check failed while ${step}.`);
  console.error(error instanceof Error ? error.message : error);
  try {
    NodeFS.mkdirSync(artifactsDir, { recursive: true });
    const logs = NodePath.join(t3Home, "userdata/logs");
    if (NodeFS.existsSync(logs)) {
      NodeFS.cpSync(logs, NodePath.join(artifactsDir, "logs"), { recursive: true });
      const serverLog = NodePath.join(logs, "server-child.log");
      if (NodeFS.existsSync(serverLog)) {
        console.error("\nLast backend output (server-child.log):");
        console.error(NodeFS.readFileSync(serverLog, "utf8").split("\n").slice(-20).join("\n"));
      }
    }
  } catch (artifactError) {
    console.error("Could not save smoke check artifacts.", artifactError);
  }
  process.exitCode = 1;
} finally {
  if (child?.pid !== undefined && child.exitCode === null && child.signalCode === null) {
    // Let the app quit cleanly, but a hung app never does; kill it so the job does not wait.
    const exited = new Promise((resolve) => child?.once("exit", resolve));
    child.kill("SIGTERM");
    await Promise.race([exited, NodeTimersPromises.setTimeout(10_000, undefined, { ref: false })]);
    child.kill("SIGKILL");
  }
  // Closing while the app still runs can wait 30s for a reply that never comes.
  await browser?.close().catch(() => {});
  NodeFS.rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
