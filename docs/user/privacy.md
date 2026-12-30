# Data and privacy in Yamare

## Where your work lives

A regular desktop install keeps its local server data in `~/.yamare` and uses a separate Yamare application profile. A new project lives in `~/.yamare/projects` unless you select an existing folder. On Windows, `~` means your user profile. Remote environments store their own data on the selected computer.

Yamare starts empty. It can detect that a provider CLI is signed in without copying another app's threads or settings. Importing provider history is an explicit action. Choosing a project folder leaves the files in place. If you ask an agent to edit files there, other apps using those files will see the changes too.

Treat the data directory as private. It can contain conversation text, attachments, logs, project instructions, reference material, checkpoints and local repositories. The desktop app uses your operating system's secure storage for the saved connection catalog. That protection does not encrypt all project data. Use account and disk protections appropriate for your work.

## What agents receive

The project instructions and knowledge you save can be sent to the providers running conversations and delegated work in that project. The coordinator receives its own instructions and the directory of named bots. Each bot also receives its own instructions. A worker preset is included in the delegation brief only when you select it. The coordinator sees that brief and can pass it on to the worker. A provider can retain earlier messages even after you remove a document. Keep passwords, private keys and unrelated confidential material out of these fields.

Personal task notes stay in the environment until you choose to send them. Review a delegation or handoff before sending it. The recipient may be a different provider. Agents can use tools and read or change files according to the permissions of their running session. A Git worktree separates file edits. It is not a security sandbox.

## Network access

- Yamare ships without an analytics destination. Product telemetry is off by default. A deployment can configure its own collection endpoint and policy. You can inspect the effective settings under Telemetry.
- The desktop client has no built-in Vercel gateway, T3 Chat account link or subscription lookup. A self-hosted relay can enforce its own connection limits.
- A signed release can check this repository on GitHub for updates. Local previews have no update feed.
- Provider discovery, authentication, model catalogs, agent calls, source control, remote access, plugins and URLs you open can contact their respective services. Each service has its own data handling terms.
- Copied desktop links use `yamare://` by default. A web deployment can set its own origin. Pairing links grant access. Share them only with the intended device.
- Custom frontends have access to connected environments and can run commands with your permissions. Only load a frontend you trust.

## Removing data

Turn off connections you no longer use and revoke access in the relevant provider or service. Archiving a thread hides it and keeps its history. Before removing a profile, quit Yamare and back up any work you want to keep, especially repositories inside `~/.yamare/projects`. Removing a local app or profile does not remove copies stored by remote environments, providers, Git hosts or backups.

For a security defect, use [private vulnerability reporting](https://github.com/richardamare/yamare/security/advisories/new). Redact tokens, pairing URLs and personal material from any diagnostic files.
