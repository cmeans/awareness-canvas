<!-- SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means -->
# Page one: approvals

**Status:** approved by Chris, 2026-12-30. Built so far: steps 2 and 3 (requests, and signing in on the site, both in mcp-awareness), and the page itself (part of step 5) against a made-up server.

## What it's for

Agents write to Awareness on your behalf. Almost everything they do can be undone, so it should just happen. A few things can't be undone, and for those a person has to say yes.

That yes can't come through the agent. An agent can misunderstand a request, be tricked by text it read, or describe the action wrongly. So Awareness needs one place where it speaks to you directly: a page of our own that says, in the server's words, what is about to happen, and that only you can approve.

This page is the first piece of awareness-canvas.

**It works if:**
- from a phone, someone who has already set up gets from the notification to "done" in under 30 seconds;
- an agent holding every key and sign-in it normally has can't approve anything;
- the page never asks about something that could have been undone.

## What you see

```
  Awareness Approvals                         Chris  ⚙

  1 thing needs your approval

  ┌──────────────────────────────────────────────────┐
  │  ⚠ DESTRUCTIVE: this can't be undone             │
  │  Delete 3 entries for good                       │
  │                                                  │
  │  Asked by   dev-laptop, today at 2:14 PM         │
  │  Undo       Not possible. Backups keep a copy    │
  │             until they expire.                   │
  │  Expires    tomorrow at 2:14 PM                  │
  │                                                  │
  │  The entries, as your agents wrote them:         │
  │   • "Old router settings"           Mar 3        │
  │   • "Draft packing list"            May 19       │
  │   • "Test note"                     Jun 2        │
  │                              Read them in full ▸ │
  │                                                  │
  │  Code from your authenticator app: [           ] │
  │  [ Don't delete ]                     [ Approve ]│
  └──────────────────────────────────────────────────┘

  Earlier: 2 approved, 1 declined ▸
```

With nothing waiting it says "Nothing needs your approval", and that you're all caught up. If more wait than it had loaded, it says so instead, with a button that shows them. When the server doesn't answer, as in a restart, the page keeps trying, and holds an answer without a code for about two minutes. It asks for a new code instead of holding one.

A destructive request says so at the top, in words as well as color: **"Destructive: this can't be undone."** That covers anything that removes data for good, now or later, so turning on automatic removal counts. Other requests carry no label. They say what they allow and how to take it back.

The server decides from the kind of action. The agent can't remove or soften the label, and an action nobody has classified shows as destructive.

The server writes every line except the entry titles. Those come from agents, so they're shown as quotes, as plain text, with hidden characters made visible.

## How it goes

1. You ask an agent to delete something for good. The agent asks Awareness.
2. Awareness records exactly which entries, deletes nothing, and gives the agent a link for you. The agent can't choose the wording on the page.
3. Your phone buzzes, if you've turned that on. The link in the chat works too.
4. You open the page, read what will happen, type the six-digit code from your authenticator app, and choose Approve.
5. Awareness deletes exactly those entries. The agent can check the result.

"Not now" needs no button: a request left alone expires after 24 hours and nothing happens. If any of the entries changes after the request was made, the request is canceled and has to be made again.

## What needs approval

At first, only what can't be undone:

| Action | Needs the page? |
|---|---|
| Save, change, move to trash, restore | No. It can be undone |
| Delete entries from the trash for good | **Yes** |
| Turn on automatic removal of old entries | **Yes** |
| Delete the whole account (later) | **Yes** |
| Give a new agent access, or share data (later) | **Yes** |

The first two "yes" rows are part of the safe-deletion work, which Chris hasn't approved for building yet. The page can be built and tested with a harmless test request before then.

## Signing in, and the code

These are two separate things:

- **Signing in** says whose page this is. It uses the same account as today (WorkOS, or whichever OpenID Connect provider a self-hosted server uses). It lets you see what's waiting and decline it.
- **The code** says yes. It's a six-digit code from an authenticator app, and it's asked for every time. You type it on this page, or in chat together with a second code (below).

**A six-digit code by itself is never accepted from a chat.** With only that, an agent could describe one thing and use the code for another. On the page, the server itself says what the code approves. The page, the notification and the agent's instructions all say so.

### Why a code, and not a passkey

The first plan used passkeys. A first try on 2026-12-29, with Firefox and KeePassXC on Linux, didn't get one added after more than an hour, even with help. That can't be the only way to approve things in something meant for anyone.

| | Code typed on our page (chosen) | Passkey (optional, later) |
|---|---|---|
| Setting up | Scan a QR code, type one code to confirm | Depends on the browser, device and password app |
| Familiar | Yes, it's how many sites do two-factor sign-in | Less so |
| Works in | Any authenticator app, and password apps such as KeePass | Many, with gaps |
| A fake page | Could trick someone into typing a code | Doesn't work |
| If our database leaked | The secret behind the codes has to be readable by our server, so it's stored encrypted, with the key kept outside the database | Only a public half is stored |

Passkeys can be added later for people who like them.

### Rules for the code

- Each code works once, for one request, and for about 30 seconds (a little longer, to allow for clocks that are slightly off).
- Five wrong codes in a row stop approvals for 15 minutes, and you're told.
- Requests are approved one at a time. There's no "approve all".

### Setting up, and losing your phone

- **Setting up:** right after a fresh sign-in, scan the QR code and type one code to confirm. Awareness tells you in your next briefing that approvals were set up.
- **Backup codes:** you get ten, each usable once, to print or keep with your passwords.
- **A new phone or app:** needs a current code or a backup code.
- **Everything lost:** for the beta, the person running the server resets it with a command, after checking it's really you. Self-service recovery comes later, with a waiting period and notices, because recovery is the usual way around a strong lock.
- **If you die or can't act:** someone you trust needs a way in that doesn't depend on knowing how Awareness works. If your sign-in and this code are in a password file they can already open, or the backup codes are with your papers, they have one. The setup page suggests this, with a short note saying what Awareness is. A proper "someone I trust" feature is for later, and the person running the server needs a stand-in as well, because they're the one who does the resets.

### Approving in chat

Chris's idea, for people who get notifications by ntfy or text message. The page always works; this saves opening it.

1. The notification carries the details straight from our server, plus a short code for that one request: "Request 47, destructive: delete 3 entries for good: Old router settings, Draft packing list, Test note. To approve in chat: K7QD."
2. In the chat, you type that code and the six-digit one from your authenticator app.
3. The agent passes both to a new Awareness tool, `confirm_request(request_code, one_time_code)`. The server checks them, does the action, and replies with what it did.

**Why both codes:** the agent can't misdescribe the action, because you read it in the notification. The request code ties your yes to that request, so the agent can't use your six digits for another one.

Rules, besides the ones for codes above:
- The server never gives the request code to an agent. The tool that makes a request says only that a notification was sent.
- If either code is wrong, the tool says only that they didn't match. Wrong tries count toward the same limit of five.
- A request code works once, and ends when its request does.
- It's offered only when the whole request fits in the notification. Otherwise the notification says to open the page.
- Turning it on is a separate choice on the page, because it puts the details on your phone's lock screen. The code goes only by ntfy or text message, never by email.
- Setting up codes, backup codes and notification settings are never done in chat.

**What it can't stop:** an agent that can also read your notifications has the request code, and could talk you into giving it the six digits. So the notification says: "Only type these codes if you asked for this."

### What stops an agent

- An agent's keys and tokens are refused by the page and everything behind it. Only a browser sign-in made on the site counts.
- Agents have no tool that sets up codes or changes notification settings. The one tool that can approve, `confirm_request`, needs two codes that only you have.
- **Where the codes are kept matters.** An agent that can read your authenticator app, or a password file while it's unlocked, could make a code. The setup page says so in a sentence, and suggests a phone. It doesn't tell anyone to switch apps.
- **What this can't stop:** something that fully controls your computer and browser while you're setting up codes, or that shows you a false screen while you approve. The setup notice is there so you'd find out.

## Notifications

An approval nobody sees just expires, so the page needs a way to reach you. You choose one or more:

| | ntfy | Email | Text message (SMS) |
|---|---|---|---|
| What you need | The free ntfy app | Nothing new | A phone number |
| Speed | Seconds | Usually under a minute, but easy to miss | Seconds |
| Cost to us | Our own small server | Low: an email sending service | The highest: a fee per message, plus registering with US phone carriers first |
| Who else could see it | Your lock screen | Your email provider, and any agent connected to your mailbox | Your lock screen, and the phone companies: texts aren't encrypted |
| Codes for approving in chat | Yes | No | Yes |

**What each one says is your choice, for each way of being reached:**

- **Short** (the default): "Request 47. Awareness: a **destructive** action needs your approval. It can't be undone." Or, when it isn't destructive: "Request 48. Awareness: an action needs your approval."
- **With details:** the same, plus what will happen and the titles of the entries. If they don't all fit, it says how many more there are. For email the page points out that a deleted entry's title will stay in your mailbox.

Both have a link to the request on the page. The page shows the same request number, so you know you're looking at the right one. The server writes the message, by the same rule as the page. If a message and the page disagree, the page is right.

**Email never carries a code for approving in chat.** Many people connect their mailbox to an AI agent, and that agent could then read the code. The link to the page works as usual.

**Rules for all three:** available once codes are set up, off until you turn them on, and checked first with a test message (for email and text, a code you type back on the page). Agents can't see or change them. When one is added or removed, the others you use are told. There's a limit on how many are sent, so an agent making many requests can't flood you or run up a bill.

### Email

It needs an email sending service, and our domain set up so that messages aren't taken for spam. A self-hosted server can use any ordinary mail server. The address you sign in with is suggested, and you can use another.

### Text messages

US carriers block texts from ordinary numbers that aren't registered, so we'd have to register as a sender first. It's the only one of the three with a noticeable cost per message, so it comes last, and a self-hosted server needs its own account with a texting service. We'd also have to store phone numbers, which belongs in the privacy work (GDPR).

### ntfy

[ntfy](https://ntfy.sh) is a free, open source notification service with Android and iPhone apps. We run our own instance, so users don't need an ntfy account, and messages don't go through the public ntfy.sh.

**It never carries an Approve button.** Approving takes the page, or both codes in chat.

**Could someone send a fake one?** Not through our ntfy server: only Awareness is allowed to post there. Email and texts are easier to fake, because anyone can send one that looks like ours. The page therefore says to compare the request number, and that you can always open the page yourself instead of using a link. Each person's messages go to a long random address (ntfy calls it a "topic") that can be read by whoever has it and written only by us. This is what a fake could do, however it arrives:

| A fake notification could | What stops it, or doesn't |
|---|---|
| Get an approval through a copy of our page | Possible, but hard: someone would have to trick you into signing in and typing a code there, and use both within about 30 seconds, for a request that's already waiting. The page tells you to check the address, and optional passkeys would close this |
| Lead you to a false sign-in page | Possible, as with any phishing message. A stolen sign-in could show what's waiting and decline it. It couldn't approve anything without a code |
| Reach someone who hasn't set up codes yet | The weak moment: a stolen sign-in could set them up. So notifications can be turned on only after codes are set up |
| Let someone else read your messages | For ntfy, only if your topic leaks. They'd learn that something is waiting, and the details if you turned those on. "New topic" on the page gives you a fresh one |

**Setting ntfy up:** on the page, choose "Send to my phone". Awareness makes up a long random topic, shows it as a QR code, and sends a test. 

**Limits to plan for:**
- **iPhones:** Apple only allows instant notifications through the app maker's own server. So our server tells ntfy.sh that a message is waiting, sending only its id and a scrambled form of the topic. The phone then fetches the message from us.
- **Android:** with a server of our own, the app keeps a connection open to get messages at once, and shows a small permanent notification that can be hidden.
- **One more public service to run:** its own address (`ntfy.mcpawareness.com`), updates and monitoring. It holds messages for hours, and entry titles only if you chose details, so there's nothing in it to back up except its settings.
- **Self-hosted Awareness servers** set the ntfy server they want to use: their own, or ntfy.sh with the weaker protection that comes with it. It's a server setting, never a user's, so nobody can point our server at machines it shouldn't reach.
- If a notification fails, whichever way it was sent, the request is still on the page and in the briefing. Notifications are the doorbell, not the record.

### What it opens up

The same doorbell can later deliver what Awareness has always described: a critical alert, or a reminder coming due, reaching you without opening a chat. That's [#219](https://github.com/cmeans/mcp-awareness/issues/219) and part of [#330](https://github.com/cmeans/mcp-awareness/issues/330). It needs something this page doesn't: the server noticing by itself, since today it works things out when an agent asks. The rule stays "the product is silence": critical alerts and reminders you set, nothing else, unless you ask for more.

Order: approvals first, then critical alerts, then reminders.

## What gets built

**In mcp-awareness (the server):**
- Requests: made by an agent's tool, and approved, declined, expired or canceled. Approving and doing the action happen in one database transaction.
- Browser sign-in. The server does the exchange with the sign-in provider and gives the browser only a protected cookie, never a token.
- Codes: the standard kind every authenticator app uses (TOTP, RFC 6238), and backup codes stored only as hashes.
- One notification sender with a part for each way: ntfy, email and, later, text messages. Adding another doesn't change the rest.
- A small web API, only what the page uses:

| Call | Does |
|---|---|
| `GET /site/me` | Who's signed in, and whether codes are set up |
| `GET /site/requests`, `GET /site/requests/{id}` | What's waiting, and the details |
| `POST /site/requests/{id}/approve`, `.../decline` | Yes (with a code), no |
| `POST /site/codes/setup`, `.../confirm`, `.../backup` | Set up codes, confirm, new backup codes |
| `GET, PUT /site/notifications`, `POST .../test`, `.../confirm` | Which notifications you get, and what they say |
| `/site/signin`, `/site/callback`, `/site/signout` | Signing in and out |

This is separate from the REST API for scripts in [#307](https://github.com/cmeans/mcp-awareness/issues/307). That one accepts agent keys, and this one must never.

**In awareness-canvas (the page):** React, Vite and Tailwind, as decided in April. It's a static build that the server hands out from the same address as the API, so there's no second service to run. Zustand waits until there's more than one page.

**What's kept afterwards:** who asked, who approved, when, and the ids of what was removed. Never the titles or text. The ids matter: after restoring an old backup, they're how we remove the same entries again.

**If the site isn't set up** on a self-hosted server, nothing can be deleted for good through an agent. The operator's command line still works.

## Its address

The page needs its own address that people learn to recognize, and that any later passkeys would be tied to.

**`my.mcpawareness.com`**, for this page and the ones after it (expired and trash, your agents, browse and export). Widgets written by an AI, when they come, get a different address, so they can never use your sign-in.

## Order of work

Each step is its own pull request, off until switched on.

1. **Try it out** (throwaway): set up codes and approve a dummy request. Done on a computer, 2026-12-29: Chris set up codes and approved both test requests at the first try. Still to do: the page on a phone, and the sign-in checks below.
2. Server: requests, with the harmless test request only.
3. Server: browser sign-in.
4. Server: codes and backup codes.
5. The page itself.
6. Notifications by email.
7. Our own ntfy server, and sending to it.
8. Approving in chat: codes in the notification, and the `confirm_request` tool.
9. Connect "delete for good", once safe deletion is approved.
10. Text messages, when someone needs them.

**Chris's part:** add the site as an application in WorkOS, add the new addresses in Cloudflare, choose an email sending service, and deploy the ntfy server. I'd write out each, step by step.

## Not in page one

Browsing or searching entries, trash and expired entries, managing agents (a page of its own since: see [site-api.md](site-api.md)), chat, windows, widgets, and approvals by more than one person.

## Still to check, in step 1

- Whether WorkOS honors a forced fresh sign-in through its standard OpenID Connect route. Its documentation describes it for its own route. If not, we use that route for setting up codes only.
- That a sign-in on the site finds the same Awareness user as the same person's sign-in from a chat app.
- How long our backups are kept, so the page can say so.

## Decided by Chris, 2026-12-29

1. Approvals use a one-time code, typed on our page next to the details. This replaces the passkey, which Chris had agreed to before the trial.
2. The address is `my.mcpawareness.com`.
3. We host our own ntfy server.
4. Awareness gets a tool for approving in chat, with the notification's code and a one-time code.
5. Notifications by ntfy, email or text message, each able to include the details and a link to the page.
6. The page and the notification both say when an action is destructive, and say nothing when it isn't.

## Sources

Read 2026-12-29: WorkOS on [step-up sign-in](https://workos.com/blog/step-up-authentication), [passkeys](https://workos.com/docs/authkit/passkeys), [Connect applications](https://workos.com/docs/authkit/connect/oauth) and [pricing](https://workos.com/pricing); the [WebAuthn standard](https://www.w3.org/TR/webauthn-3/); [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238) on one-time codes; Twilio on [registering to send texts in the US](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc); [OWASP on authorizing transactions](https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html); ntfy on [publishing and limits](https://docs.ntfy.sh/publish/) and [privacy](https://docs.ntfy.sh/privacy/).
