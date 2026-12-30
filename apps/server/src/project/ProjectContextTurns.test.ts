import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { EventId, ProjectId, TurnItemId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ProjectSpaceContent } from "@t3tools/contracts/projectSpace";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import type { ProviderEventBuilder } from "../../testkit/story/ProviderEvents.ts";
import { Provider, Story, Thread } from "../../testkit/story/Story.ts";
import type { CommandBuilder } from "../../testkit/story/ThreadCommands.ts";
import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProjectSpaces from "./ProjectSpaces.ts";

const name = "project-context";
const projectId = ProjectId.make(`project:${name}`);
const model = (instance: string) => ({
  instanceId: ProviderInstanceId.make(instance),
  model: "test-model",
});
const story = Story.make({
  name,
  defaultModel: model("codex"),
  providers: { codex: { driver: "codex" }, claude: { driver: "claudeAgent" } },
});

// The story reuses this database: layers built inside a provided layer share its memo map.
const layerTest = Layer.mergeAll(ProjectSpaces.layer, ProjectStore.layer).pipe(
  Layer.provide(NodeCrypto.layerDigest),
  Layer.provideMerge(SqlitePersistence.layerMemory),
  Layer.provideMerge(NodeServices.layer),
);

const setup = Effect.gen(function* () {
  const at = "2026-03-24T00:00:00.000Z";
  const workspaceRoot = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
  yield* (yield* ProjectStore.ProjectStoreV2).apply({
    aggregateKind: "project",
    aggregateId: projectId,
    sequence: 1,
    occurredAt: at,
    eventId: EventId.make("project-created"),
    commandId: null,
    causationEventId: null,
    correlationId: null,
    metadata: {},
    type: "project.created",
    payload: {
      projectId,
      title: "Project",
      workspaceRoot,
      defaultModelSelection: null,
      scripts: [],
      createdAt: at,
      updatedAt: at,
    },
  });
  const spaces = yield* ProjectSpaces.ProjectSpaces;
  const save = (change: Partial<ProjectSpaceContent>) =>
    Effect.gen(function* () {
      const { revision, updatedAt: _, ...space } = yield* spaces.get(projectId);
      yield* spaces.save({ ...space, ...change, expectedRevision: revision });
    }).pipe(Effect.orDie);
  /** Saves the project space between the previous story step and `command`. */
  const after = (change: Partial<ProjectSpaceContent>, command: CommandBuilder): CommandBuilder => {
    if (command.peerId !== undefined) throw new Error("not used");
    return {
      ...command,
      build: (ctx, threadId) => Effect.andThen(save(change), command.build(ctx, threadId)),
    };
  };
  return { save, after };
});

const compacted = (threadId: ThreadId): ProviderEventBuilder => {
  const template = Provider.assistantMessage(threadId, "compacted");
  return {
    ...template,
    build: Effect.fnUntraced(function* (turn) {
      const now = yield* DateTime.now;
      const id = TurnItemId.make(`compaction:${turn.runId}`);
      return {
        events: [
          {
            type: "turn_item.updated",
            driver: turn.driver,
            turnItem: {
              id,
              threadId: turn.threadId,
              runId: turn.runId,
              nodeId: turn.rootNodeId,
              providerThreadId: turn.providerThreadId,
              providerTurnId: turn.providerTurnId,
              nativeItemRef: null,
              parentItemId: null,
              ordinal: turn.runOrdinal * 100 + 50,
              type: "compaction",
              driver: turn.driver,
              status: "completed",
              title: null,
              startedAt: now,
              completedAt: now,
              updatedAt: now,
            },
          },
        ],
        ingested: (event) => event.type === "turn-item.updated" && event.payload.id === id,
      };
    }),
  };
};

const finish = (threadId: ThreadId) => Story.emit(Provider.turnCompleted(threadId));

it.effect("sends project context once per conversation, and again when it changes or is lost", () =>
  Effect.gen(function* () {
    const { save, after } = yield* setup;
    const t = Thread.ref("context");
    const turn = (command: CommandBuilder, text: string | RegExp) => [
      Story.when(command),
      ...Story.turnStarts(t, text),
      finish(t),
    ];
    yield* save({
      instructions: "RULE-1",
      knowledge: [{ id: "doc", title: "Doc", text: "FACT" }],
    });
    yield* story(
      Story.when(Thread.create(t)),
      ...turn(Thread.send(t, "first"), /RULE-1[\s\S]*FACT[\s\S]*User message:\nfirst$/),
      ...turn(Thread.send(t, "second"), "second"),
      ...turn(
        after({ instructions: "RULE-2" }, Thread.send(t, "third")),
        /RULE-2[\s\S]*User message:\nthird$/,
      ),
      // A command must open the prompt, so the change waits for the next message.
      ...turn(after({ instructions: "RULE-3" }, Thread.send(t, "/status")), "/status"),
      Story.when(Thread.send(t, "fourth")),
      ...Story.turnStarts(t, /RULE-3[\s\S]*User message:\nfourth$/),
      Story.emit(compacted(t)),
      finish(t),
      Story.advance("1 second"),
      ...turn(Thread.send(t, "fifth"), /RULE-3[\s\S]*User message:\nfifth$/),
      ...turn(Thread.send(t, "sixth"), "sixth"),
      // Another provider's conversation has none of it.
      Story.when(Thread.send(t, "seventh", { modelSelection: model("claude") })),
      Story.call(story.providers.codex.unloadThread, { threadId: t }),
      Story.succeed(story.providers.codex.unloadThread),
      ...Story.turnStarts(t, /RULE-3[\s\S]*User message:\nseventh$/),
      finish(t),
      ...turn(
        after({ instructions: "", knowledge: [] }, Thread.send(t, "eighth")),
        /^The user removed this project's context[^\n]*\n\nUser message:\neighth$/,
      ),
      ...turn(Thread.send(t, "ninth"), "ninth"),
      Story.projection(t, (projection) => {
        assert.notMatch(JSON.stringify(projection), /RULE-|FACT|removed this project/);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(layerTest)),
);

it.effect("sends the context again when a refused or dropped prompt never carried it", () =>
  Effect.gen(function* () {
    const { save } = yield* setup;
    yield* save({ instructions: "RULE" });
    const t = Thread.ref("refused");
    yield* story(
      Story.when(Thread.create(t)),
      Story.when(Thread.send(t, "one")),
      Story.call(Provider.startTurn, { threadId: t, text: /RULE/ }),
      Story.fail(
        Provider.startTurn,
        Provider.startError("rate limit exceeded", { refusedBeforePrompt: true }),
      ),
      Story.when(Thread.send(t, "two")),
      ...Story.turnStarts(t, /RULE/),
      Story.emit(Provider.turnInterrupted(t, { promptDropped: true })),
      Story.when(Thread.send(t, "three")),
      ...Story.turnStarts(t, /RULE[\s\S]*three$/),
      finish(t),
      Story.when(Thread.send(t, "four")),
      ...Story.turnStarts(t, "four"),
    );
  }).pipe(Effect.scoped, Effect.provide(layerTest)),
);

it.effect("retries a dropped removal notice until the native conversation has seen it", () =>
  Effect.gen(function* () {
    const { save, after } = yield* setup;
    yield* save({ instructions: "OBSOLETE" });
    const t = Thread.ref("removed");
    yield* story(
      Story.when(Thread.create(t)),
      Story.when(Thread.send(t, "one")),
      ...Story.turnStarts(t, /OBSOLETE/),
      finish(t),
      Story.when(after({ instructions: "" }, Thread.send(t, "two"))),
      ...Story.turnStarts(t, /removed this project's context/),
      Story.emit(Provider.turnInterrupted(t, { promptDropped: true })),
      Story.when(Thread.send(t, "three")),
      ...Story.turnStarts(t, /removed this project's context/),
      finish(t),
      Story.when(Thread.send(t, "four")),
      ...Story.turnStarts(t, "four"),
    );
  }).pipe(Effect.scoped, Effect.provide(layerTest)),
);

it.effect("gives a delegated child the project context without its parent's role", () =>
  Effect.gen(function* () {
    const { save, after } = yield* setup;
    yield* save({ instructions: "RULE" });
    const lead = Thread.ref("lead");
    const child = Thread.ref("worker");
    yield* story(
      Story.when(Thread.create(lead)),
      Story.when(after({ coordinatorThreadId: lead }, Thread.send(lead, "plan it"))),
      ...Story.turnStarts(lead, /RULE[\s\S]*role: coordinator[\s\S]*User message:\nplan it$/),
      Story.when(Thread.delegate(lead, "build it", { as: child })),
      ...Story.turnStarts(
        child,
        /^(?![\s\S]*project role: )[\s\S]*RULE[\s\S]*User message:\n[\s\S]*build it/,
      ),
    );
  }).pipe(Effect.scoped, Effect.provide(layerTest)),
);
