<!-- SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means -->
# Security policy

awareness-canvas is the web site for [mcp-awareness](https://github.com/cmeans/mcp-awareness). Its first page is where people approve things that can't be undone, so please report anything that could get around that.

## Reporting a vulnerability

**Please don't report it in a public issue, discussion or pull request.**

Use GitHub's [private vulnerability reporting](https://github.com/cmeans/awareness-canvas/security/advisories/new) (Security tab, then **Report a vulnerability**). You need a GitHub account, and only you and the maintainer see the report.

It helps to say what an attacker could do, how to reproduce it, and which commit or version you used.

If private reporting doesn't work for you, open a public issue titled "Security contact request", without any details, and the maintainer will arrange a private way to talk.

## What to expect

One person maintains this project. These are targets, not guarantees:

| | Target |
|---|---|
| A reply that your report arrived | Within 72 hours |
| Whether it's confirmed, and why | Within 14 days |
| A fix | As soon as possible, the most serious first |
| Public disclosure, agreed with you | Once a fix is out, or up to 90 days after it's confirmed |

If you hear nothing in that time, please send a reminder. If your report leads to a fix, the advisory credits you unless you'd rather it didn't. There's no paid bounty.

## What this covers

- **Covered:** the code, build and workflows in this repository. For example: showing text from an agent as anything but plain text, a way to hide what a request does, or anything that lets another site or an agent approve one.
- **The server** (sign-in, codes, the API) is in mcp-awareness: use [its policy](https://github.com/cmeans/mcp-awareness/blob/main/SECURITY.md).
- **Not covered:** testing against the maintainer's own running site, flooding, tricking people, and flaws in other projects' packages, which are best reported to them.

If you act in good faith, leave other people's data alone and give the maintainer reasonable time to respond, the maintainer won't take legal action against you or report you for your research.
