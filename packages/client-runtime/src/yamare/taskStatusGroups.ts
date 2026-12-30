// Adapted from krl-gr/upcomputer (MIT). See third-party-licenses/upcomputer.txt.
/** The standard statuses, in the order their groups show by default. */
export const DEFAULT_STATUS_GROUP_ORDER = [
  "Needs You",
  "Failed",
  "Blocked",
  "In Review",
  "In Progress",
  "To Do",
  "Queued",
  "To Verify",
  "Idea",
  "Done",
  "Cancelled",
] as const;

/** Groups that start collapsed until the user opens them. */
const START_COLLAPSED: ReadonlySet<string> = new Set(["done", "cancelled"]);

/** Statuses are free text: one group per status whatever its letter case. */
function statusGroupKey(status: string): string {
  return status.trim().toLowerCase();
}

/** Whether a group is open: the user's choice, else open but for Done and Cancelled. */
function isStatusGroupOpen(open: Readonly<Record<string, boolean>>, key: string): boolean {
  return open[key] ?? !START_COLLAPSED.has(key);
}

export interface TaskStatusGroup<T> {
  readonly key: string;
  readonly title: string;
  /** The server's count for the list's filters; loaded tasks may be fewer. */
  readonly count: number;
  readonly tasks: readonly T[];
  readonly open: boolean;
}

/**
 * One group per status with tasks (counted, or loaded before its count
 * arrives), in the user's order. A status without tasks keeps its place in
 * `order`, so its group comes back where it was.
 */
export function taskStatusGroups<T extends { readonly status: string }>(input: {
  readonly tasks: readonly T[];
  /** Tasks per status key, from the server. */
  readonly counts: ReadonlyMap<string, number>;
  /** Status names to title the groups. */
  readonly statuses: readonly string[];
  readonly statusFilter: string | null;
  readonly order: readonly string[];
  readonly open: Readonly<Record<string, boolean>>;
}): { readonly groups: readonly TaskStatusGroup<T>[]; readonly order: readonly string[] } {
  const titles = new Map<string, string>(
    DEFAULT_STATUS_GROUP_ORDER.map((status) => [statusGroupKey(status), status]),
  );
  const custom = new Map<string, string>();
  for (const status of [...input.statuses, ...input.tasks.map((task) => task.status)]) {
    const key = statusGroupKey(status);
    if (key && !titles.has(key) && !custom.has(key)) custom.set(key, status.trim());
  }
  for (const [key, title] of [...custom].sort((left, right) => left[1].localeCompare(right[1])))
    titles.set(key, title);

  const byKey = new Map<string, T[]>();
  for (const task of input.tasks) {
    const key = statusGroupKey(task.status);
    const list = byKey.get(key);
    if (list) list.push(task);
    else byKey.set(key, [task]);
  }

  // Every status ever ordered or known now, so a hidden group's place survives a reorder.
  const defaultKeys = [...titles.keys()];
  const order = [...input.order, ...defaultKeys.filter((key) => !input.order.includes(key))];
  const filterKey = input.statusFilter === null ? null : statusGroupKey(input.statusFilter);
  return {
    order,
    groups: order
      .filter(
        (key) =>
          (filterKey === null || key === filterKey) &&
          ((input.counts.get(key) ?? 0) > 0 || byKey.has(key)),
      )
      .map((key) => ({
        key,
        title: titles.get(key) ?? key,
        count: input.counts.get(key) ?? byKey.get(key)?.length ?? 0,
        tasks: byKey.get(key) ?? [],
        open: isStatusGroupOpen(input.open, key),
      })),
  };
}
