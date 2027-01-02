<!-- SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means -->
# The site's API

**Status: version 1**, agreed between the two projects' Dev sessions on 2026-12-30. The calls for agents and their keys were added the same day. [mcp-awareness](https://github.com/cmeans/mcp-awareness) implements it and this page uses it, so a change needs both sides to agree. [page-one-approvals.md](page-one-approvals.md) is the plan for approvals, and wins if the two differ.

Only a browser sign-in made on the site counts here. The server refuses agents' keys and tokens on every address below.

## Rules for every call

- Same address as the page. Bodies are JSON, in both directions.
- The browser sends a sign-in cookie that scripts can't read. No token ever reaches the page, and the page stores nothing in the browser.
- The server checks the browser's `Origin` header on every `POST` and `PUT`, from a script or a form, and refuses anything but the site's own address (403). So the page must not set a `no-referrer` policy: browsers would then send `Origin: null` with the sign-out form.
- Replies carry `Cache-Control: no-store`.
- Times are ISO 8601 with a time zone. The page shows them in the person's own.
- The page ignores fields it doesn't know, so the server can add some.

## Who's signed in

`GET /site/me`

```json
{ "name": "Chris", "codes_set_up": true, "approvals_locked_until": null, "agents": true }
```

A server with the calls for the dashboard will also say `"dashboard": true`.

A server without a key for codes leaves `codes_set_up` and `approvals_locked_until` out: a missing `codes_set_up` means false, and a missing `approvals_locked_until` means null.

`approvals_locked_until` is a time while codes are stopped after five wrong ones in a row, and otherwise null. Everything that takes a code shares that count.

The page also asks this right before it sends a change, to see whether the server is there. With no reply, one that isn't JSON (such as a proxy's 502) or `unavailable`, it holds the change and asks again, for about two minutes. It waits up to 30 seconds for each reply. After 20 it tells the person that it's waiting. It never sends a change twice by itself, and never holds a code: once it has said that it's waiting, it asks for a new one.

`agents` says that the server has the calls for agents and their keys. An older one leaves it out.

## Requests

| Call | Reply |
|---|---|
| `GET /site/requests?state=waiting` | A list: what's waiting, newest first |
| `GET /site/requests?state=answered` | A list: everything else (approved, declined, canceled, expired), newest first |
| `GET /site/requests/{id}` | One request |
| `POST /site/requests/{id}/approve` with `{"code": "123456"}` | The request, approved and done |
| `POST /site/requests/{id}/decline` | The request, declined. No code needed |

Lists take `limit` and `offset`, and look like `{"entries": [...], "has_more": false}`.

A request:

```json
{
  "id": "0b8f...",
  "number": 47,
  "action": "test",
  "state": "waiting",
  "title": "Test request",
  "details": "This is only a test. Approving it changes nothing.",
  "destructive": false,
  "created": "2026-12-30T14:14:00+00:00",
  "expires": "2026-12-31T14:14:00+00:00",
  "requested_by": { "id": "dev-laptop", "basis": "key" },
  "decided": null,
  "decided_by": null
}
```

- `state` is `waiting`, `approved`, `declined`, `canceled` or `expired`.
- `title`, `details` and `destructive` are the server's own, and the page shows them as they are. A request without `destructive` is shown as destructive.
- `requested_by` is the agent that asked, and `decided_by` is whoever answered: the person on this page, an agent that canceled, or the server itself. Either can be null: the page says "Not known". An `id` in them can be a name an agent chose, so it's shown as plain text, with hidden characters made visible, and as a quote unless it has 1 to 64 lowercase letters, digits, `.`, `_` or `-`, starting with a letter or digit.
- `basis` says where that `id` comes from: `key` (a registered agent's name), `oauth-client` (an app's id at the sign-in provider, often unreadable), `server`, or `site`. `{"id": "site", "basis": "site"}` is an answer given on this page, shown as "You, on this site". One the page doesn't know is shown like the first three.
- The entries a request is about, and how to undo it, come with safe deletion. Lists will leave the entries out; `GET /site/requests/{id}` will have them.

## Codes

| Call | Reply |
|---|---|
| `POST /site/codes/setup` | `{"secret": "BASE32", "uri": "otpauth://totp/..."}`. Needs a fresh sign-in, and `{"code": "123456"}` if codes are already set up |
| `POST /site/codes/confirm` with `{"code": "123456"}` | `{"backup_codes": ["...", ...]}`: ten, shown once |
| `POST /site/codes/backup` with `{"code": "123456"}` | The same: ten new ones. The old ones stop working |

- To replace the authenticator app, `setup` takes a code from the old one or a backup code, and `confirm` one from the new app. The old app and its backup codes work until `confirm` succeeds.
- A fresh sign-in is one checked in the last 10 minutes. Only `setup` needs it.
- A started setup lasts 30 minutes.
- When `confirm` or `backup` gets `unavailable` or no answer, the codes may have changed all the same, and the new backup codes were never shown. `GET /site/me` says whether codes are set up. New backup codes can then be made with a code from the app.
- `approve` checks that the request is waiting before it looks at the code, so `not_waiting` never uses a code up. `action_failed` does.
- When only this person has no codes yet, the other errors come before `codes_not_set_up` too: only a call that would otherwise work gets it. A server without a key for codes sends it first.
- A server without a key for codes answers `/site/codes/*` with a plain 404, and `approve` with `codes_not_set_up`.
- The page draws the QR code itself and never sends the secret anywhere.
- Wherever a `code` is asked for, except to confirm a new setup, a backup code works too.
- The page sends a code as it was typed. The server ignores spaces and hyphens, and upper or lower case in backup codes.

## Agents and their keys

Each agent gets a key of its own, also each Claude Code agent (one for each role and repo), so that Awareness knows which one made a call. An app that signs in as the person needs no key, but all the agents in it then look like one. The page says so, and never that Claude Code needs no key.

| Call | Reply |
|---|---|
| `GET /site/agents` | `{"entries": [...], "mcp_url": "https://.../mcp"}`: all of them, by name. `mcp_url` is the address an agent connects to, or null if the server doesn't know it |
| `POST /site/agents` with `{"name": "dev-website", "kind": "ai-agent"}` | 201 and the agent. No code needed |
| `POST /site/agents/{id}/keys` with `{"days": 90, "code": "123456"}` | 201 and `{"key": "awareness_...", "entry": {...}}`: the key, shown once, and its entry. `days` is 30, 90 or 365 |
| `POST /site/agents/{id}/disable` | The agent. No code needed. All its keys stop at once |
| `POST /site/agents/{id}/enable` with `{"code": "123456"}` | The agent. Its keys work again, unless they were canceled or have expired |
| `POST /site/keys/{id}/cancel` | The key's entry. No code needed. It can't be undone |

An agent:

```json
{
  "id": "0b8f...",
  "name": "dev-website",
  "kind": "ai-agent",
  "created": "2026-12-30T14:14:00+00:00",
  "disabled": null,
  "changes": { "added": 3, "changed": 2, "deleted": 1 },
  "keys": [
    {
      "id": "0123456789ab",
      "state": "working",
      "created": "2026-12-30T14:14:00+00:00",
      "expires": "2027-03-30T14:14:00+00:00",
      "canceled": null,
      "last_used": null
    }
  ]
}
```

- `kind` is `ai-agent`, `script` or `service`. One made on the server itself can also be `human`.
- `disabled` is when it was turned off, or null.
- `changes` counts the entries the agent added, changed and deleted with its own keys in the last 30 days. A server that doesn't count them leaves it out.
- A key's `state` is `working`, `expired` or `canceled`. They come newest first, and stay in the list for good. A `working` key of an agent that's off doesn't work until the agent is on again.
- `last_used` can be five minutes behind.
- A name has 1 to 64 lowercase letters, digits, `.`, `_` or `-`, and starts with a letter or digit. It can't be changed, and an agent can't be deleted. One person can have 100.
- `disable` and `cancel` can be repeated safely. So can `enable`: with the agent already on, it doesn't look at the code.
- `not_found`, `agent_off` and `bad_request` never use a code up, and don't count as a wrong try.
- After `unavailable` or no answer to making a key, there may be one that nobody has seen. The page loads the list again, and says to cancel it.
- The person's next briefing says that a key was made or an agent was turned on.

## Signing in and out

Ordinary links and form posts, not calls from a script:

- `GET /site/signin?return=/...` goes to the sign-in provider and comes back to `return`. `return` is a path on the server's own address, at most 500 characters, and not under `/site/`. Anything else goes to `/`. `&fresh=1` asks the provider for a new sign-in even if there's one already.
- `GET /site/callback` is where the provider sends the browser back.
- `POST /site/signout` is a form. It signs out of this site only, and every page with the button says so. The sign-in provider may sign the person straight back in. It comes back to `/`.
- A sign-in lasts 7 days.
- When signing in goes wrong, the server shows a small page of its own, with a link to try again.

## The dashboard (agreed, not built yet)

Agreed between the Dev sessions on 2027-01-01. The server doesn't have these calls yet: `GET /site/me` will say `"dashboard": true` once it does.

| Call | Reply |
|---|---|
| `GET /site/alerts` | A list: active alerts, newest first |
| `GET /site/reminders?state=pending` | A list: the soonest due first, those without a time last. Without `state`, every open one: pending, fired, active and snoozed |
| `GET /site/activity` | `{"entries": [...], "has_more": false}`, newest first. Changes and actions, and reads too with `?reads=true` |
| `GET /site/layout` | `{"version": "...", "layout": {...}}`, or both null if there's none |
| `PUT /site/layout` with the version it had and the new layout | The same, as it is now |

- Alerts and reminders take `limit` (at most 100) and `offset`, and say how many there are in all: `{"entries": [...], "has_more": false, "total": 212}`. Activity has no `total`. Its reply has the cursor for the next part in `next` (null at the end), to send as `before` instead of `offset`.
- Reading through these calls isn't logged as reading the entries.
- An alert has `id`, `source`, `level`, `message`, `created`, `updated` and `suppressed`.
- A reminder has `id`, `goal`, `state`, `urgency`, `due` (or null), `source`, `tags`, `created`, `updated`, `created_by` and `updated_by`, like `requested_by` above. One that's past due can still be `pending`, so the page goes by the time.
- An activity has `time`, `by` (from the sign-in, or null), `action` (`read`, `created`, `updated`, `deleted`, `restored`, `purged` or `acted`), `detail` (the agent's own words, for `acted`), `tool` (for reads) and `entry`: its `id`, `type` and text, without the text if it's in the trash, and null if it's gone. Reads from before the server had these calls have no `by`.
- Layouts are Awareness records of the person. They hold places, sizes and settings, at most 32 KiB, and never bring in a panel that the person didn't accept. The page saves a few seconds after the last change. If another device saved since, `PUT` gets a 409 `layout_changed` with the `version` and `layout` as they are now.

## Errors

A 4xx or 5xx status, with:

```json
{ "error": { "code": "wrong_code", "message": "That code didn't match.", "tries_left": 3 } }
```

The page chooses its words by `code`, and shows `message` for one it doesn't know.

Some replies don't have this body: a refused `Origin`, an unknown address or method, and the pages the server shows itself when signing in or out goes wrong. The page treats any reply without it as a general failure, except a 404 that isn't JSON on `/site/codes/*`: then it says that the server can't work with codes.

| `code` | Status | Means | Also has |
|---|---|---|---|
| `signed_out` | 401 | Not signed in, or the sign-in ended | |
| `fresh_sign_in_needed` | 403 | Sign in again first | |
| `codes_not_set_up` | 409 | Approving needs codes, and there are none yet | |
| `code_needed` | 409 | `setup` came without a code, or with only spaces or hyphens, and codes are already set up. Not a wrong try | |
| `setup_ended` | 409 | `confirm` came with no setup started, or too late. Not a wrong try | |
| `codes_unreadable` | 409 | The server's key for codes was changed or lost, so none can work. Whoever runs the server has to reset them. Any call with a code can get this | |
| `bad_request` | 400 | A list call without a valid `state`, `limit` (at most 100) or `offset`, a layout over 32 KiB, or a body that didn't arrive whole | |
| `wrong_code` | 403 | The code didn't match, or was used before (but see `code_used`). An empty one isn't counted | `tries_left` |
| `bad_name` | 400 | An agent can't have this name | |
| `name_taken` | 409 | There's already an agent with this name | |
| `too_many_agents` | 409 | This person has 100 agents already | |
| `agent_off` | 409 | A new key needs the agent to be on | |
| `code_used` | 403 | The code from the app is right, but it's the one this person used last, and each works once. From every call that takes a code, except `confirm`. Not a wrong try, and it doesn't clear the count of wrong ones. An older code is a `wrong_code` | |
| `locked` | 429 | Five wrong codes in a row | `until` |
| `not_found` | 404 | This person has no such request, agent or key | |
| `not_waiting` | 409 | Already answered, canceled or expired | `request`, as it is now |
| `unavailable` | 503 | The server can't answer right now. After an approve or decline, it may still have gone through: ask for the request again before trying again. The same goes for no reply at all | |
| `layout_changed` | 409 | Another device saved its arrangement of the dashboard since | `version` and `layout`, as they are now |
| `action_failed` | 500 | The code was right, but the action failed. Nothing was changed and the request is still waiting | |

## The page itself

The server hands out this repo's build, plain files, from the same address.

- `/` is the page. `/?request={id}` opens one request: notifications link to that. Anyone can write such a link, so the page takes only a well-formed id (a UUID) from it and shows "not found" for the rest.
- `/?codes` is where codes and backup codes are set up.
- `/?agents` is where agents and their keys are managed.
- `/?dashboard` is the dashboard. The page adds nothing else to the address.
- The page loads nothing from other addresses and has no inline scripts or styles, so the server sends the `Content-Security-Policy` in [vite.config.ts](../vite.config.ts). The browser tests run under it.
- Files under `/assets/` have a fingerprint in their names and can be cached for good. `index.html` is sent with `Cache-Control: no-store`: otherwise the browser's Back button could bring back a page that showed backup codes or a key.

## How a build reaches the server

Each GitHub Release of this repo has the build attached:

- `awareness-canvas-<version>.tar.gz`, with `index.html` at its root. It holds only plain files and folders.
- The same name with `.sha256` added: its SHA-256, as `sha256sum` writes it. The release's text has it too.

A published version never changes: a fix is a new version. The repository's settings see to it: published releases are immutable, and only the maintainer can move or delete a `v*` tag. Only the maintainer and the Dev bot can make one. mcp-awareness keeps the version it wants and its SHA-256 in a file, and one script fetches and checks it, for its Docker image and for production alike (being built there).

To make a release:

1. Set the version in a pull request: `npm version <version> --no-git-tag-version`. Its body says that approving it releases the version.
2. Once it's merged, tag that commit on `main` as `v<version>` and push the tag. `.github/workflows/release.yml` builds and tests the page, and prepares the release as a draft.
3. Check the draft's files against its SHA-256, then publish it. That can't be undone.

## Not settled yet

1. **Forcing a fresh sign-in:** the server asks for one, but nobody has checked yet that WorkOS really does it.
2. **Notification settings** get their own section once the server side is designed.
