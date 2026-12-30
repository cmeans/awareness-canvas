<!-- SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means -->

# How the CLA check works

Everyone who contributes agrees to the [Contributor License Agreement](../CLA.md) once. [CLA assistant](https://cla-assistant.io), a hosted service, asks for it on a person's first pull request, and reports a `license/cla` status on every pull request.

- **The text** is [CLA.md](../CLA.md). CLA assistant reads a copy in a public Gist of the maintainer's, so change both together. A changed Gist asks everyone to sign again.
- **Signatures** are kept by CLA assistant. The maintainer sees and exports them there.
- **Who doesn't sign:** the maintainer and the project's bots, listed in CLA assistant's settings for this repository.

## Bots, and pull requests that change workflows

CLA assistant can't read a pull request that changes `.github/workflows/`, so it never reports on one. For the bots in `.github/cla-bot-allowlist`, `.github/workflows/cla-bot-bypass.yml` reports `license/cla` instead. It runs from `main`, so a pull request can't add its own author to the list.

- To add or remove a bot, change that file and CLA assistant's settings.
- GitHub blocks this kind of workflow by default in public repositories. The repository's Actions policy has to allow `pull_request_target` for it.
- Another workflow could report `license/cla` too. Look closely at any pull request that adds or changes one.
