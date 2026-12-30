<!-- SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means -->
# The site's API

**Status: proposal, version 0.** Nothing on the server implements it yet. [mcp-awareness](https://github.com/cmeans/mcp-awareness) implements it and this page uses it, so a change needs both sides to agree. [page-one-approvals.md](page-one-approvals.md) is the plan, and wins if the two differ.

Only a browser sign-in made on the site counts here. The server refuses agents' keys and tokens on every address below.

## Rules for every call

- Same address as the page. Bodies are JSON, in both directions.
- The browser sends a sign-in cookie that scripts can't read. No token ever reaches the page, and the page stores nothing in the browser.
- Every `POST` and `PUT` the page's script sends carries the header `X-Awareness-Site: 1`. Another site can't add it without permission. The server refuses a call without it.
- Replies carry `Cache-Control: no-store`.
- Times are ISO 8601 with a time zone. The page shows them in the person's own.
- The page ignores fields it doesn't know, so the server can add some.

## Who's signed in

`GET /site/me`

```json
{ "name": "Chris", "codes_set_up": true, "approvals_locked_until": null }
```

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
- `requested_by` is the agent that asked, and `decided_by` is whoever answered: the person on this page, or an agent that canceled. Either can be null: the page says "Not known". An `id` in them can be a name an agent chose, so it's shown as plain text, as a quote, with hidden characters made visible.
- Listing the entries a request is about, and how to undo it, come with safe deletion.

## Codes

| Call | Reply |
|---|---|
| `POST /site/codes/setup` | `{"secret": "BASE32", "uri": "otpauth://totp/..."}`. Needs a fresh sign-in |
| `POST /site/codes/confirm` with `{"code": "123456"}` | `{"backup_codes": ["...", ...]}`: ten, shown once |
| `POST /site/codes/backup` with `{"code": "123456"}` | The same: ten new ones. The old ones stop working |

- The page draws the QR code itself and never sends the secret anywhere.
- Wherever a `code` is asked for, except to confirm a new setup, a backup code works too.
- The page sends a code as it was typed. The server ignores spaces and hyphens, and upper or lower case in backup codes.

## Signing in and out

Ordinary links and form posts, not calls from a script:

- `GET /site/signin?return=/...` goes to the sign-in provider and comes back to `return`. The server accepts only a path on its own address. `&fresh=1` asks for a new sign-in even if there's one already.
- `GET /site/callback` is where the provider sends the browser back.
- `POST /site/signout` signs out and comes back to `/`. It can't pass through the sign-in provider's own address on the way: the page's policy (`form-action 'self'`) makes the browser refuse that. It's a form, so it can't carry the header above: the server checks the browser's `Origin` header instead.

## Errors

A 4xx or 5xx status, with:

```json
{ "error": { "code": "wrong_code", "message": "That code didn't match.", "tries_left": 3 } }
```

The page chooses its words by `code`, and shows `message` for one it doesn't know.

| `code` | Status | Means | Also has |
|---|---|---|---|
| `signed_out` | 401 | Not signed in, or the sign-in ended | |
| `fresh_sign_in_needed` | 403 | Sign in again first | |
| `codes_not_set_up` | 409 | Approving needs codes, and there are none yet | |
| `wrong_code` | 403 | The code didn't match, or was used before | `tries_left` |
| `locked` | 429 | Five wrong codes in a row | `until` |
| `not_found` | 404 | This person has no such request | |
| `not_waiting` | 409 | Already answered, canceled or expired | `request`, as it is now |
| `action_failed` | 500 | The code was right, but the action failed. Nothing was changed and the request is still waiting | |

## The page itself

The server hands out this repo's build, plain files, from the same address.

- `/` is the page. `/?request={id}` opens one request: notifications link to that. Anyone can write such a link, so the page takes only a well-formed id (a UUID) from it and shows "not found" for the rest.
- The page loads nothing from other addresses and has no inline scripts or styles, so the server sends the `Content-Security-Policy` in [vite.config.ts](../vite.config.ts). The browser tests run under it.
- Files under `/assets/` have a fingerprint in their names and can be cached for good. `index.html` can't.

## Not agreed yet

1. **What `basis` can be** in `requested_by` and `decided_by`, and what `decided_by` holds for an answer given on the page.
2. **Signing out of the sign-in provider too**, or only of this site.
3. **Replacing the authenticator app.** The plan says that needs a current code or a backup code, so `setup` or `confirm` has to take one when codes are already set up. Which?
4. **A list and its details.** The list returns whole requests. Once requests carry entries, should it leave those out?
5. **Notification settings** get their own section once the server side is designed.
6. **How a build reaches the server.** Proposed: this repo publishes versioned builds on GitHub, and mcp-awareness pins one by checksum.
