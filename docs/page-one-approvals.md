# Page one: approvals

**Status:** draft for Chris's review, 2026-12-29. Nothing here is built.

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
  Awareness                                   Chris  ⚙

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
  │  [ Don't delete ]        [ Approve with passkey ]│
  └──────────────────────────────────────────────────┘

  Earlier: 2 approved, 1 declined ▸
```

With nothing waiting it says "Nothing needs your approval", and that's all.

A destructive request says so at the top, in words as well as color: **"Destructive: this can't be undone."** That covers anything that removes data for good, now or later, so turning on automatic removal counts. Other requests carry no label. They say what they allow and how to take it back.

The server decides from the kind of action. The agent can't remove or soften the label, and an action nobody has classified shows as destructive.

The server writes every line except the entry titles. Those come from agents, so they're shown as quotes, as plain text, with hidden characters made visible.

## How it goes

1. You ask an agent to delete something for good. The agent asks Awareness.
2. Awareness records exactly which entries, deletes nothing, and gives the agent a link for you. The agent can't choose the wording on the page.
3. Your phone buzzes, if you've turned that on. The link in the chat works too.
4. You open the page, read what will happen, and touch the fingerprint reader (or use your face or device PIN).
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

## Signing in, and the passkey

These are two separate things:

- **Signing in** says whose page this is. It uses the same account as today (WorkOS, or whichever OpenID Connect provider a self-hosted server uses). It lets you see what's waiting and decline it.
- **The passkey** says yes. It's asked for every time, for that one request.

### Three ways to do the passkey

| | How | Good | Not so good |
|---|---|---|---|
| **A. Awareness checks the passkey itself** (recommended) | The browser's standard passkey support, checked by our server | Always a fingerprint, face or PIN. Tied to the one request being approved. Works with any sign-in provider, so self-hosted servers get it too. No fee | We store the public half of each passkey, and we handle lost ones |
| **B. WorkOS asks you to sign in again** | Their "fresh sign-in" feature | Least code | It repeats the way you first signed in. For someone who used Google or an emailed code, that's no passkey. It proves you signed in recently, not what you approved. WorkOS only |
| **C. Turn on passkeys at WorkOS** | Passkeys as a way to sign in | WorkOS stores them | Same limits as B, and WorkOS advises a custom domain first, listed at $99 a month |

A is the only one where the "yes" belongs to one exact request.

### Setting up, and losing, a passkey

- **First passkey:** right after a fresh sign-in, on the page. Awareness then tells you in your next briefing, and by notification if that's on.
- **More passkeys:** need approval with one you already have. The page suggests adding a second. Many phones and password managers copy passkeys to your other devices anyway.
- **All lost:** for the beta, the person running the server resets it with a command, after checking it's really you. Self-service recovery comes later, with a waiting period and notices, because recovery is the usual way around a strong lock.

- **If you die or can't act:** someone you trust needs a way in that doesn't depend on knowing how Awareness works. With the passkey in a password file they can already open, and a note there saying what it's for, they have one. Your sign-in account needs to be in there too. The setup page suggests this. A proper "someone I trust" feature is for later, and the person running the server needs a stand-in as well, because they're the one who resets lost passkeys.

**What the first try taught us** (2026-12-29, Firefox and KeePassXC on Linux). An experienced user got stuck adding a passkey, and had also forgotten one made nine months earlier for another site, whose other half turned out to be missing. So the page has to:
- say what's about to happen before the browser's own message appears, and what to do if it says "Touch your security key" and you don't have one: cancel it, and check that your password app is connected and has passkeys turned on;
- list each passkey with a name, the app it was saved in, when it was added and when it was last used;
- offer a quick "test my passkey", so a missing one is found before it's needed, and suggest a second one as a backup.

Setting up has to work for people who have never heard of a passkey. If the first testers get stuck here too, we need an easier way to approve before the beta grows.

### What stops an agent

- An agent's keys and tokens are refused by the page and everything behind it. Only a browser sign-in made on the site counts.
- Agents have no tool that approves, adds a passkey or changes notification settings.
- Each passkey check is made for one request, works once and lasts five minutes.
- **Any passkey app works, including the one you already use.** People should keep this passkey where they keep everything else, so that they, or someone they trust, can find it. Some apps ask for less at the moment of approval: KeePassXC, for example, only shows a box to click while its database is unlocked, and our server can't tell. Something controlling the computer's mouse could click it. The setup page says so in a sentence, and suggests approving from a phone that asks for a fingerprint, or setting the app to lock itself quickly. It doesn't tell anyone to switch apps.
- **What this can't stop:** something that fully controls your computer and browser while you're setting up your first passkey, or that shows you a false screen while you approve. The first-passkey notice is there so you'd find out.

## Notifications with ntfy

An approval nobody sees just expires, so the page needs a way to reach you. [ntfy](https://ntfy.sh) is a free, open source notification service with Android and iPhone apps. We run our own instance, so users don't need an ntfy account.

**What it sends:** one of two messages, and tapping it opens the page:

- "Awareness: a **destructive** action needs your approval. It can't be undone."
- "Awareness: an action needs your approval."

The server picks the message, by the same rule as the page. It never names entries, agents or counts. If a message and the page disagree, the page is right. It goes through our own server, not the public ntfy.sh.

**It never carries an Approve button.** The notification is only a pointer to the page.

**Could someone send a fake one?** Not through our server: only Awareness is allowed to post there. Each person's messages go to a long random address (ntfy calls it a "topic") that can be read by whoever has it and written only by us. Someone could still send a message that looks like ours another way, such as a text or an email, so this is what a fake could do:

| A fake notification could | What stops it, or doesn't |
|---|---|
| Get an approval through a copy of our page | It can't. A passkey made for our address doesn't work on any other |
| Lead you to a false sign-in page | Possible, as with any phishing message. A stolen sign-in could show what's waiting and decline it. It couldn't approve, or add a passkey, because both need one you already have |
| Reach someone who has no passkey yet | The weak moment: a stolen sign-in could add the first one. So notifications can be turned on only after a passkey is set up |
| Let someone else read your messages | Only if your topic leaks, and all they'd learn is that something is waiting. "New topic" on the page gives you a fresh one |

**Setting it up:** on the page, choose "Send to my phone". Awareness makes up a long random topic, shows it as a QR code, and sends a test. It's available once you have a passkey, and off until you turn it on, and agents can't see or change it.

**Limits to plan for:**
- **iPhones:** Apple only allows instant notifications through the app maker's own server. So our server tells ntfy.sh that a message is waiting, sending only its id and a scrambled form of the topic. The phone then fetches the message from us.
- **Android:** with a server of our own, the app keeps a connection open to get messages at once, and shows a small permanent notification that can be hidden.
- **One more public service to run:** its own address (`ntfy.mcpawareness.com`), updates and monitoring. It holds messages for hours, never entries, so there's nothing in it to back up except its settings.
- **Self-hosted Awareness servers** set the ntfy server they want to use: their own, or ntfy.sh with the weaker protection that comes with it. It's a server setting, never a user's, so nobody can point our server at machines it shouldn't reach.
- If a notification fails, the request is still on the page and in the briefing. ntfy is the doorbell, not the record.

### What it opens up

The same doorbell can later deliver what Awareness has always described: a critical alert, or a reminder coming due, reaching you without opening a chat. That's [#219](https://github.com/cmeans/mcp-awareness/issues/219) and part of [#330](https://github.com/cmeans/mcp-awareness/issues/330). It needs something this page doesn't: the server noticing by itself, since today it works things out when an agent asks. The rule stays "the product is silence": critical alerts and reminders you set, nothing else, unless you ask for more.

Order: approvals first, then critical alerts, then reminders.

## What gets built

**In mcp-awareness (the server):**
- Requests: made by an agent's tool, and approved, declined, expired or canceled. Approving and doing the action happen in one database transaction.
- Browser sign-in. The server does the exchange with the sign-in provider and gives the browser only a protected cookie, never a token.
- Passkeys, using the open source Python library `webauthn` (BSD license).
- The ntfy sender.
- A small web API, only what the page uses:

| Call | Does |
|---|---|
| `GET /site/me` | Who's signed in, and whether a passkey is set up |
| `GET /site/requests`, `GET /site/requests/{id}` | What's waiting, and the details |
| `POST /site/requests/{id}/challenge`, `.../approve`, `.../decline` | The passkey check, yes, no |
| `GET, POST, DELETE /site/passkeys` | List, add, remove |
| `GET, PUT /site/notifications`, `POST .../test` | ntfy settings |
| `/site/signin`, `/site/callback`, `/site/signout` | Signing in and out |

This is separate from the REST API for scripts in [#307](https://github.com/cmeans/mcp-awareness/issues/307). That one accepts agent keys, and this one must never.

**In awareness-canvas (the page):** React, Vite and Tailwind, as decided in April. It's a static build that the server hands out from the same address as the API, so there's no second service to run. Zustand waits until there's more than one page.

**What's kept afterwards:** who asked, who approved, when, and the ids of what was removed. Never the titles or text. The ids matter: after restoring an old backup, they're how we remove the same entries again.

**If the site isn't set up** on a self-hosted server, nothing can be deleted for good through an agent. The operator's command line still works.

## Its address

The page needs its own address, and passkeys belong to it permanently: change it, and everyone sets up again.

**`my.mcpawareness.com`**, for this page and the ones after it (expired and trash, your agents, browse and export). Widgets written by an AI, when they come, get a different address, so they can never use your sign-in or your passkey.

## Order of work

Each step is its own pull request, off until switched on.

1. **Try it out** (throwaway): sign in, add a passkey and approve a dummy request, on a phone and a laptop. This answers the open checks below.
2. Server: requests, with the harmless test request only.
3. Server: browser sign-in.
4. Server: passkeys.
5. The page itself.
6. Our own ntfy server, and sending to it.
7. Connect "delete for good", once safe deletion is approved.

**Chris's part:** add the site as an application in WorkOS, add the new addresses in Cloudflare, and deploy the ntfy server. I'd write out each, step by step.

## Not in page one

Browsing or searching entries, trash and expired entries, managing agents, chat, windows, widgets, email and text messages, and approvals by more than one person.

## Still to check, in step 1

- Whether WorkOS honors a forced fresh sign-in through its standard OpenID Connect route. Its documentation describes it for its own route. If not, we use that route for the first passkey only.
- That a sign-in on the site finds the same Awareness user as the same person's sign-in from a chat app.
- Passkeys on the phones and browsers the first testers use, and which password managers really ask each time.
- How long our backups are kept, so the page can say so.

## Decided by Chris, 2026-12-29

1. Awareness checks the passkey itself (option A).
2. The address is `my.mcpawareness.com`.
3. We host our own ntfy server.
4. The page and the notification both say when an action is destructive, and say nothing when it isn't.

## Sources

Read 2026-12-29: WorkOS on [step-up sign-in](https://workos.com/blog/step-up-authentication), [passkeys](https://workos.com/docs/authkit/passkeys), [Connect applications](https://workos.com/docs/authkit/connect/oauth) and [pricing](https://workos.com/pricing); the [WebAuthn standard](https://www.w3.org/TR/webauthn-3/); [py_webauthn](https://github.com/duo-labs/py_webauthn); ntfy on [publishing and limits](https://docs.ntfy.sh/publish/) and [privacy](https://docs.ntfy.sh/privacy/).
