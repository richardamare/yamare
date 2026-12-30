# Yamare FAQ

## Where do I start?

[Install Yamare](install.md), check your provider on the [welcome page](welcome-page.md) and [create a project](projects.md). A new project can have its own shared reference material, a coordinator conversation, named specialists and personal tasks.

## Do I need a new provider account?

Yamare uses the accounts available on the host. You can use an existing authenticated provider, including a supported [Claude Code login](providers-claude.md). Calls use that provider’s subscription or API terms. Each delegated worker and reviewer can consume additional usage. Personal tasks and project setup work before you connect a model.

## Can I choose different models for different roles?

Yes. Connect the providers on the project’s host, choose a coordinator and select an available model when you create a bot, delegate a task or ask for review. Check the actual worker thread after sending. Availability depends on the selected provider and account.

## How do I get a reliable status report?

Open **Tasks → Worker tasks** and choose **Check in**. Review the message and narrow it with filters if needed. Inspect a worker’s reply and any test evidence before accepting the result in **My tasks**. An interrupted or uncertain send may need manual follow-up. See [troubleshooting](projects.md#troubleshooting).

## Will Yamare move existing chats or settings?

A fresh install has its own profile. Choosing an existing folder gives agents access to that folder with the permissions you grant. Conversation history and project settings stay in their own application. See [privacy](privacy.md).

## Can I connect a remote machine?

Yes, with a compatible server you control. See [remote access](remote-access.md) and [background services](background-service.md). Matching CLI archives must be published before automatic SSH installation can work. Yamare includes no hosted relay account.

## Which computers can I use?

Apple silicon is the primary target. [Installation](install.md) covers preview builds for Windows and Linux. [Updates](updating.md) explains the first signed Mac install and subsequent releases.

## What if my provider does not appear?

Check **Settings → Providers** on the environment running the project. Verify the provider is installed, authenticated and visible on that host’s PATH. See [provider setup](install.md#providers).
