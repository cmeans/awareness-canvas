<!-- SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means -->
# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

The web site for [mcp-awareness](https://github.com/cmeans/mcp-awareness), starting with a page where people approve things that can't be undone, and one for their agents and the agents' keys.

- `docs/page-one-approvals.md` is the approved plan for the first page. It wins over other documents.
- `docs/site-api.md` is the contract with the server. The server side is built in mcp-awareness: agree on a change with its Dev session first. Never build a server here.
- `fake/api.ts` stands in for the server in development and the browser tests, and is never in the build. Keep it in step with `docs/site-api.md`. `/site/fake` lists its situations: add one for each new state of the page.
- The maintainer approved the page for agents and keys (`/?agents`) on 2026-12-30. `docs/site-api.md` says what it can do.
- The maintainer approved the dashboard's first stage (`/?dashboard`) on 2027-01-01: four panels in windows, without a chat. It becomes the front page once it has proven itself.
- `docs/design.md` is the wider design. Build nothing else from it until the maintainer approves it.

## Commands

Node 24 (`.nvmrc`, and what CI uses), or 22.12 or later in the 22 series.

```bash
npm ci
npx playwright install chromium  # once, for the browser tests
npm run dev                      # the page, reloading as you edit, with the fake server
npm run lint                     # oxlint, and Prettier's formatting check
npm run format                   # fix the formatting
npm run typecheck
npm test                         # unit tests: src/**/*.test.{ts,tsx}, and the workflows: .github/tests/ (needs jq, and GNU find and tar)
npm run test:browser             # build, then test the build in Chromium (CI adds WebKit): e2e/
npx playwright test -g "narrow"  # one browser test, on the last build
```

## Rules for the page

- **Text from agents is data.** Show it as plain text, as a quote, with hidden and direction-changing characters made visible. Never as HTML or Markdown. An agent's name goes without quotes if it starts with a lowercase letter or digit, has at most 64 characters, and has only lowercase letters, digits, `.`, `_` and `-`.
- **The server says what a request does.** Show its `title`, `details` and `destructive` as they are. A request without `destructive` counts as destructive. Say so in words, not only color.
- **Nothing from other addresses:** no CDNs, web fonts, analytics or error trackers. No inline scripts or styles. The browser tests run under the strict policy in `vite.config.ts`: fix the page, don't loosen the policy.
- **Nothing kept in the browser:** no localStorage, sessionStorage or tokens. Clear a code after each try.
- **For anyone, on a phone first:** plain words, and it works by keyboard and with a screen reader. Every new state gets an accessibility check in light and dark.
- Colors and fonts are the tokens in `src/index.css`, which follow mcpawareness.com.
- Add a package only when it clearly saves work. Pin exact versions. Packages can't run install scripts, and npm 11.10 or later refuses versions less than 7 days old (`.npmrc`): `npx npm@11 install <package>`.

## Releases

`docs/site-api.md` ("How a build reaches the server") has the steps. The maintainer's approval of a version's pull request covers the whole release: Dev then pushes the tag, checks the draft's files and publishes it.

## Pull requests

- One concern each. Title in the form `feat: ...`, `fix: ...`, `docs: ...`, `ci: ...` or `chore: ...`.
- The body has a `## Summary` and a `## QA` checklist: what to do, and what should happen.
- A test for every behavior, and the README when it no longer tells the truth.
- Labels move by themselves (`.github/workflows/pr-labels*.yml`). Only the maintainer applies `QA Approved`, which the `QA Gate` check waits for.
- `pr-labels.yml`, `pr-labels-ci.yml` and `qa-gate.yml` come from mcp-awareness, partly with mcp-synology's fixes, and the scan in `gitleaks.yml` from mcp-awareness-infra, as each file's header says: fix a bug in both.
- Source files, workflows and documents (not images) start with the `SPDX-License-Identifier` line the others have.
