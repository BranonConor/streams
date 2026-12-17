![Streams: orchestration, but serene](docs/images/hero.png)

# Streams

**Orchestration, but serene.**

Agentic workstream visualizer for the GitHub Copilot App.

Streams is a side panel for the [GitHub Copilot app](https://github.com/features/copilot). When Copilot is juggling several pieces of work for you at once, Streams shows each one as a simple card: what it is, where it stands, and whether it needs you.

You don't have to scroll back through a long chat to figure out what's going on. Just glance at the panel.

![The Streams panel in light and dark mode](docs/images/light-and-dark.png)

## What you get

- **One card per piece of work.** For example "Checkout redesign" or "Database migration". Copilot keeps each card up to date as it works. Cards can link to the PR, issue or doc they're about, so you can jump straight to it.
- **A clear status on every card.** In progress, needs input, blocked, pending or completed, always written out in words.
- **You stay in charge.** Copilot can only *suggest* a new card. It shows up under "Awaiting your approval", and you decide whether to keep it.
- **A short history.** Open "History" on any card to see what happened, newest first.
- **A head start on old conversations.** Open Streams in a chat that's already full of work and click **Seed from this conversation**. Copilot reads back through the chat and suggests cards for the work that's still going.
- **Quiet by design.** A soft glow drifts around cards that are active or waiting on you, and everything else stays still. Light and dark themes are both included.

### What the statuses mean

| Status | What it means |
|---|---|
| **In progress** | Copilot is working on it right now. |
| **Needs input** | Copilot is waiting for you. The card says what it needs. |
| **Blocked** | Something is in the way. The card says what. |
| **Pending** | Not started yet. |
| **Completed** | Done and checked. |

### Completed or needs input?

You never have to say "looks good" just to move a card along. Copilot asks itself one question: *can this work keep going without you?*

- **If yes, it's Completed.** Copilot finished what you asked and checked that it works. If you have more feedback later, the card simply goes back to In progress.
- **If no, it's Needs input.** That only happens when Copilot asked you something, like "Option A or B?", or needs something only you can do, like approving, signing in or sharing a password. The card always says what it's waiting for.
- **Nice-to-haves don't count.** A tip like "you could also add a profile picture" won't hold a card at Needs input. It's marked Completed with the tip written on the card.
- **Copilot reads your next message.** If you say thanks, move on to something else, or build on what it made, Copilot takes that as a sign you're happy. A card that was only waiting for your okay becomes Completed, as long as the work was actually checked.

## See it in action

<table>
<tr>
<td width="33%" valign="top"><img src="docs/images/live.gif" alt="Cards update on their own as Copilot works. A new card is suggested and approved, then its history is opened." width="100%"><br><b>Cards keep themselves up to date.</b> As Copilot works, statuses change on their own. When it spots new work, it suggests a card, and you approve it.</td>
<td width="33%" valign="top"><img src="docs/images/seed.gif" alt="An empty panel. Seed from this conversation is clicked, a flowing animation plays, then three suggested cards appear and are approved together." width="100%"><br><b>Start from a busy chat.</b> Click <b>Seed from this conversation</b> and Copilot suggests cards for the work that's still going. Approve them all at once.</td>
<td width="33%" valign="top"><img src="docs/images/manage.gif" alt="A card is renamed from its menu, another is archived, then the Archived tab is opened." width="100%"><br><b>Tidy up anytime.</b> Use the <b>•••</b> menu on any card to rename, archive or delete it. Archived cards wait in their own tab.</td>
</tr>
</table>

## Install

**You need:** the GitHub Copilot app on a Mac or Linux computer. Windows hasn't been tested yet.

### The easy way: ask Copilot

Copy this prompt into a Copilot chat and send it:

```text
Install Streams for me from https://github.com/BranonConor/streams.
Clone the repo into ~/.copilot/streams-src (or run git pull there if it
already exists), then run ./scripts/install.sh from that folder. When it
finishes, reload extensions and open the Streams canvas
(canvasId "streams", instanceId "streams"). Tell me if any step fails.
```

Copilot downloads Streams, installs it, and opens the panel. To update later, send the same prompt again.

### By hand

1. **Download Streams.** Open a terminal and run:

   ```sh
   git clone https://github.com/BranonConor/streams.git
   cd streams
   ```

2. **Install it.**

   ```sh
   ./scripts/install.sh
   ```

   This copies Streams into your Copilot folder (`~/.copilot`). Nothing else on your computer is changed.

3. **Turn it on.** Start a new chat in the Copilot app. In a chat you already had open, type **"reload extensions"** first.

## Use it

**Open the panel.** In any Copilot chat, type:

> Open Streams

The panel opens on the right. As Copilot works, it adds and updates cards for you.

**Start from an existing chat.** If the chat already has lots of work in it, the empty panel shows a **Seed from this conversation** button. Click it, and the panel shows a flowing loader while Copilot reads back through the chat and suggests cards for the work that's still going. Approve the ones you want, one at a time or with **Approve all**.

**Approve new cards.** When Copilot thinks something new has started, it suggests a card and tells you why. Click **Approve** to keep it or **Decline** to say no.

**Tidy up.** Use the **•••** button on a card to rename, archive or delete it. Archived cards move to the **Archived** tab, and you can bring them back.

**Change the look.** The sliders button at the top right lets you pick System, Light or Dark, and turn the glow on or off.

## Good to know

- **Each chat has its own cards.** The cards in one chat never show up in another.
- **Cards update when Copilot replies.** Copilot updates them as it works, not every second. Each card shows when it last changed.
- **Everything stays on your computer.** Cards are saved in the chat's own folder. The panel makes no network requests, and nothing is sent anywhere.
- **Copilot gets a reminder if it forgets.** If Copilot changes files but doesn't update a card, Streams reminds it once before it finishes. Chats without cards are never interrupted.
- **It's an experiment.** Copilot follows written guidance about how to keep cards tidy and honest. Usually it does a good job, but it can still make a mistake. You can always rename, archive or delete a card.

## Update or remove

**Update:** send the install prompt above to Copilot again. Or, in the `streams` folder, run:

```sh
git pull
./scripts/install.sh
```

Then type "reload extensions" in your chats. Your theme and glow settings are kept.

**Remove:**

```sh
./scripts/uninstall.sh
```

## Trouble?

- **I don't see Streams.** Start a new chat, or type "reload extensions" in the one you're in, then ask Copilot to "Open Streams".
- **A button says "This session is running an older Streams".** Type "reload extensions" in that chat and try again.
- **Copilot made too many cards.** Archive or delete the extras, and tell Copilot which cards to keep using. It's meant to keep just a few long-lived cards and update them.

Found a bug or have an idea? [Open an issue](https://github.com/BranonConor/streams/issues).

## For developers

Curious how it works, or want to change it? See [How Streams works](docs/HOW-IT-WORKS.md). To run the tests, use Node 22 or later and run `npm test`.

## License

The code is MIT licensed. The Streams name, logo and brand assets belong to HappyMachines and aren't covered by the code license. The panel bundles the Manrope typeface under the SIL Open Font License (`extension/ui/fonts/OFL.txt`).

*Streams by HappyMachines.*
