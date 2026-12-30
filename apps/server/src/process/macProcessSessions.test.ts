import { assert, describe, it } from "@effect/vitest";

import { makeMacProcessSessions } from "./macProcessSessions.ts";

describe("detached macOS agent sessions", () => {
  it("only accepts adopted children born in the recorded session", () => {
    let time = 10;
    const sids = new Map([
      [100, 100],
      [101, 100],
      [102, 102],
      [103, 102],
    ]);
    const sessions = makeMacProcessSessions(
      (pid) => sids.get(pid),
      () => time,
    );
    const exited = sessions.register(100);
    const job = { pid: 101, ppid: 1, startTimeSeconds: 11 };
    assert.isUndefined(sessions.register(101));
    assert.isUndefined(sessions.register(1));
    assert.isTrue(sessions.owns(job));
    assert.isFalse(sessions.owns({ ...job, pid: 100 }));
    assert.isFalse(sessions.owns({ ...job, ppid: 2 }));
    assert.isFalse(sessions.owns({ ...job, pid: 103 }));
    assert.isFalse(sessions.owns({ ...job, pid: 999 }));
    assert.isFalse(sessions.owns({ ...job, startTimeSeconds: 9 }));
    time = 12;
    exited?.();
    sids.set(100, -1);
    assert.isTrue(sessions.owns(job));
    assert.isFalse(sessions.owns({ ...job, startTimeSeconds: 13 }));
    sids.set(100, 100);
    assert.isFalse(sessions.owns(job));
    sids.delete(100);
    assert.isFalse(sessions.owns(job));
  });

  it("keeps the CLI and its stdio servers separate through exit and PID reuse", () => {
    let time = 10;
    const sids = new Map([
      [100, 100],
      [200, 200],
      [201, 200],
    ]);
    const sessions = makeMacProcessSessions(
      (pid) => sids.get(pid),
      () => time,
    );
    const closeCli = sessions.register(100);
    const closeServer = sessions.register(200);
    const job = { pid: 201, ppid: 1, startTimeSeconds: 11 };
    time = 12;
    closeCli?.();
    sids.set(100, -1);
    assert.isTrue(sessions.owns(job));
    closeServer?.();
    sids.set(200, -1);
    assert.isTrue(sessions.owns(job));
    time = 20;
    sids.set(200, 200);
    sessions.register(200);
    closeServer?.();
    assert.isFalse(sessions.owns(job));
    assert.isTrue(sessions.owns({ ...job, startTimeSeconds: 21 }));
    sids.set(201, 400);
    assert.isFalse(sessions.owns({ ...job, startTimeSeconds: 21 }));
  });
});
