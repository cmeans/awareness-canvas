<!-- SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means -->
# The site's API

**Status: version 1**, agreed between the two projects' Dev sessions on 2026-12-30. The server side is being built, starting with signing in. [mcp-awareness](https://github.com/cmeans/mcp-awareness) implements it and this page uses it, so a change needs both sides to agree. [page-one-approvals.md](page-one-approvals.md) is the plan, and wins if the two differ.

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
{ "name": "Chris", "codes_set_up": true, "approvals_locked_until": null }
```

Until the server has codes, it sends only `name`: a missing `codes_set_up` means false, and a missing `approvals_locked_until` means null.

`approvals_locked_until` is a time while approvals are stopped after five wrong codes, and otherwise null.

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
- `requested_by` is the agent that asked, and `decided_by` is whoever answered: the person on this page, an agent that canceled, or the server itself. Either can be null: the page says "Not known". An `id` in them can be a name an agent chose, so it's shown as plain text, as a quote, with hidden characters made visible.
- `basis` says where that `id` comes from: `key` (a registered agent's name), `oauth-client` (an app's id at the sign-in provider, often unreadable), `server`, or `site`. `{"id": "site", "basis": "site"}` is an answer given on this page, shown as "You, on this site". One the page doesn't know is shown like the first three.
- The entries a request is about, and how to undo it, come with safe deletion. Lists will leave the entries out; `GET /site/requests/{id}` will have them.

## Codes

| Call | Reply |
|---|---|
| `POST /site/codes/setup` | `{"secret": "BASE32", "uri": "otpauth://totp/..."}`. Needs a fresh sign-in, and `{"code": "123456"}` if codes are already set up |
| `POST /site/codes/confirm` with `{"code": "123456"}` | `{"backup_codes": ["...", ...]}`: ten, shown once |
| `POST /site/codes/backup` with `{"code": "123456"}` | The same: ten new ones. The old ones stop working |

- To replace the authenticator app, `setup` takes a code from the old one or a backup code, and `confirm` one from the new app. The old app and its backup codes work until `confirm` succeeds.
- The page draws the QR code itself and never sends the secret anywhere.
- Wherever a `code` is asked for, except to confirm a new setup, a backup code works too.
- The page sends a code as it was typed. The server ignores spaces and hyphens, and upper or lower case in backup codes.

## Signing in and out

Ordinary links and form posts, not calls from a script:

- `GET /site/signin?return=/...` goes to the sign-in provider and comes back to `return`. `return` is a path on the server's own address, at most 500 characters, and not under `/site/`. Anything else goes to `/`. `&fresh=1` asks for a new sign-in even if there's one already: not settled, and ignored for now, because WorkOS doesn't document a way to force one here.
- `GET /site/callback` is where the provider sends the browser back.
- `POST /site/signout` is a form. It signs out of this site only, not of the sign-in provider, which may sign the person straight back in: the page says so near the button. It comes back to `/`.
- A sign-in lasts 7 days.
- When signing in goes wrong, the server shows a small page of its own, with a link to try again.

## Errors

A 4xx or 5xx status, with:

```json
{ "error": { "code": "wrong_code", "message": "That code didn't match.", "tries_left": 3 } }
```

The page chooses its words by `code`, and shows `message` for one it doesn't know.

Some replies don't have this body: a refused `Origin`, an unknown address or method, and the pages the server shows itself when signing in or out goes wrong. The page treats any reply without it as a general failure.

| `code` | Status | Means | Also has |
|---|---|---|---|
| `signed_out` | 401 | Not signed in, or the sign-in ended | |
| `fresh_sign_in_needed` | 403 | Sign in again first | |
| `codes_not_set_up` | 409 | Approving needs codes, and there are none yet | |
| `wrong_code` | 403 | The code didn't match, or was used before | `tries_left` |
| `locked` | 429 | Five wrong codes in a row | `until` |
| `not_found` | 404 | This person has no such request | |
| `not_waiting` | 409 | Already answered, canceled or expired | `request`, as it is now |
| `unavailable` | 503 | The server can't answer right now. After an approve or decline, it may still have gone through: ask for the request again before trying again. The same goes for no reply at all | |
| `action_failed` | 500 | The code was right, but the action failed. Nothing was changed and the request is still waiting | |

## The page itself

The server hands out this repo's build, plain files, from the same address.

- `/` is the page. `/?request={id}` opens one request: notifications link to that. Anyone can write such a link, so the page takes only a well-formed id (a UUID) from it and shows "not found" for the rest.
- The page loads nothing from other addresses and has no inline scripts or styles, so the server sends the `Content-Security-Policy` in [vite.config.ts](../vite.config.ts). The browser tests run under it.
- Files under `/assets/` have a fingerprint in their names and can be cached for good. `index.html` can't.

## How a build reaches the server

Agreed, not built yet. Each GitHub Release of this repo will have the build attached as a `tar.gz`, with `index.html` at its root. mcp-awareness will keep the version it wants and its SHA-256 in a file, and one script will fetch and check it, for its Docker image and for production alike.

## Not settled yet

1. **Forcing a fresh sign-in**, for `&fresh=1` and `fresh_sign_in_needed`.
2. **Notification settings** get their own section once the server side is designed.
