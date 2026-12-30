import * as DateTime from "effect/DateTime";

type SessionLifetime = { readonly start: number; end?: number };

/** Remember only sessions led by a detached child we actually launched. */
export function makeMacProcessSessions(
  sessionId: (pid: number) => number | undefined,
  now = () => DateTime.toEpochSeconds(DateTime.nowUnsafe()),
) {
  const leaders = new Map<number, SessionLifetime>();
  return {
    register(pid: number) {
      if (pid <= 1 || sessionId(pid) !== pid) return undefined;
      const leader: SessionLifetime = { start: now() };
      leaders.set(pid, leader);
      return () => {
        leader.end ??= now();
      };
    },
    owns(row: { pid: number; ppid: number; startTimeSeconds: number }) {
      // Only a reparented job that escaped its original process group needs this fallback.
      if (row.ppid !== 1 || leaders.size === 0) return false;
      const sid = sessionId(row.pid);
      if (sid === undefined || sid === row.pid) return false;
      const leader = leaders.get(sid);
      if (!leader || row.startTimeSeconds < leader.start) return false;
      // Once the launcher exits, reject a newly started job or a reused leader PID.
      return leader.end === undefined
        ? sessionId(sid) === sid
        : row.startTimeSeconds <= leader.end && sessionId(sid) === -1;
    },
  };
}
