import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

// Inspect the code that will run. Source maps can mention upstream build tools,
// and the parser still recognizes old app.t3.codes links without opening them.
const removed = [
  "Vercel AI Gateway",
  "fx login",
  "https://ai-gateway.vercel.sh",
  "https://t3.chat/",
  "https://t3.codes/",
  "https://relay.t3.codes",
  "https://us.i.posthog.com",
  "https://eu.i.posthog.com",
];

export function checkBundle(directory) {
  let count = 0;
  for (const root of ["apps/desktop/dist-electron", "apps/server/dist"]) {
    const path = NodePath.join(directory, root);
    for (const entry of NodeFS.readdirSync(path, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.(?:[cm]?js|html)$/.test(entry.name)) continue;
      const file = NodePath.join(entry.parentPath, entry.name);
      const text = NodeFS.readFileSync(file, "utf8");
      for (const marker of removed) {
        if (text.includes(marker)) {
          throw new Error(`Removed service ${marker} in ${NodePath.relative(directory, file)}`);
        }
      }
      count++;
    }
  }
  return count;
}

if (import.meta.main) {
  const count = checkBundle(process.cwd());
  console.log(`Checked ${count} compiled files for removed services.`);
}
