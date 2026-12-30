<!-- SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means -->

# How the CLA check works

Everyone who contributes agrees to the [Contributor License Agreement](../CLA.md) once. [CLA assistant](https://cla-assistant.io), a hosted service, asks for it on a person's first pull request, and reports a `license/cla` status on every pull request.

- **The text** is [CLA.md](../CLA.md). CLA assistant reads a copy in a public Gist of the maintainer's, so change both together. A changed Gist asks everyone to sign again.
- **Signatures** are kept by CLA assistant. The maintainer sees and exports them there.
- **Who signs:** everyone who wrote a commit in the pull request, not only the person who opened it.
- **Who doesn't:** the maintainer and the project's bots. CLA assistant's settings for this repository list them.
- **If you've signed and the check still waits:** your commits probably use an email address that isn't on your GitHub account. [Add it to your account](https://github.com/settings/emails), or change the commits.

mcp-awareness also has a workflow that reports `license/cla` for bots. It isn't needed here: it was for pull requests that change workflows, which CLA assistant now handles.
