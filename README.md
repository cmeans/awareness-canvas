<!-- SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means -->
<p align="center">
  <img src="docs/branding/awareness-logo-wordmark.svg" alt="awareness" width="400">
</p>

# awareness-canvas

> A canvas where your AI builds the dashboard.

`awareness-canvas` is the visual companion to [mcp-awareness](https://github.com/cmeans/mcp-awareness). Instead of a fixed dashboard with pre-built widgets, you have a chat panel and a spatial canvas. Ask your AI for a visualization and it generates a React component on the fly, queries Awareness for the data, and renders it as a draggable, resizable widget on your canvas.

Over time, your canvas becomes your personalized dashboard — not because you configured it, but because you asked for what you wanted and kept what was useful.

## Status

**Just started.** So far there are two plain web pages, one for approving things that can't be undone (see [docs/page-one-approvals.md](docs/page-one-approvals.md)), and one for your agents and their keys, and a first dashboard: a canvas with windows for approvals, alerts, reminders and what your agents did. The dashboard shows up once the server has the calls for it. mcp-awareness serves the pages from this repo's [releases](https://github.com/cmeans/awareness-canvas/releases). The chat panel, and the widgets your AI makes, come later: see [docs/design.md](docs/design.md).

## How it works

1. You type in the chat panel: "Show me my pending intentions on a timeline"
2. The AI generates a self-contained React component that queries Awareness
3. The widget appears on the canvas — drag it, resize it, keep it or close it
4. Say "add a tag cloud next to it" and another widget appears
5. Your layout persists across sessions

## What makes this different

- **No widget catalog to learn.** You describe what you want in natural language.
- **Widgets are data-aware from birth.** The AI generates them with the query baked in.
- **The AI knows your data shape** (via `get_stats`, `get_tags`) and can suggest visualizations.
- **Widgets can be conversational.** "This chart looks wrong, filter out the test entries" and the AI regenerates it in place.
- **Some core widgets ship pre-built** for zero-friction onboarding.

## Working on it

You need Node 24, or 22.12 or later in the 22 series.

```bash
npm ci
npm run dev
```

The page then talks to a made-up server on your own computer (`fake/api.ts`). Add `/site/fake` to the address to choose what the page finds: a destructive request, no codes set up, a server that's down, and so on. The code is always `123456`, and `654321` is one that was already used. The dashboard, which real servers don't have yet, is at `/?dashboard`.

[CLAUDE.md](CLAUDE.md) lists the other commands and the rules for the page. [docs/site-api.md](docs/site-api.md) describes how the page talks to the server.

## Relationship to mcp-awareness

`mcp-awareness` is the store — knowledge, intentions, alerts, patterns. It speaks MCP.

`awareness-canvas` is the surface — a web app. Its own pages will talk to Awareness directly, and AI-made widgets will go through the AI. Neither touches the database directly.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Contributors sign a short [agreement](CLA.md) once.

## License

[AGPL-3.0-or-later](LICENSE). The project is also offered under a separate commercial license, for organizations that can't use software under the AGPL. The licenses of the fonts and packages in the page are in `dist/licenses/` after a build.

---

*Part of the [Awareness](https://github.com/cmeans/mcp-awareness) ecosystem. Copyright (c) 2026 Chris Means.*
