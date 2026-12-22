# GigOS launch video — 3 minutes, one take

Record at 1440×900, cursor visible, no music under the voice. Two windows ready
before you press record:

- **A.** Terminal, in `~/gigos`, font size 18+.
- **B.** Chrome with two tabs: `http://localhost:3315/?step=find` (portal story)
  and `http://localhost:3314/triage` (the real app in demo mode).

Before recording: `npm run demo` running on :3314, `python3 -m http.server 3315 -d bb-portal`
running on :3315, and `claude` logged in (your CLI session had expired on 21 Dec;
run `claude` once and sign in, or the live proposal step will fail on camera).

Say the **bold** lines; the rest is what to do.

---

## 0:00 — Cold open (terminal, window A)

Type, don't paste:

```
curl -fsSL https://raw.githubusercontent.com/Pranav-Patil-Solutions/gigos/main/scripts/install.sh | bash
```

While it runs:

**"This is GigOS. It isn't an app. There's no sign-up, no dashboard in someone
else's cloud. It's a skill: one command installs it on your machine, and your own
AI runs it."**

Installer prints "GigOS is installed… Brain: Claude Code (your subscription, no API key)".

**"It uses the Claude Code subscription I already pay for. If you run Ollama or
LM Studio instead, it uses that. Nothing leaves your laptop."**

## 0:35 — Your lane (terminal)

```
npm run setup -- --market shopify
```

The table prints: 10 names, their hourly rate, rating, jobs done, country, and
under it "Skills they share: 1 Website Design (7)  2 WordPress (7)  3 HTML (6) …".

**"Setup asks four things. Your lane — twelve to pick from, or type your own.
Then it pulls the top ten earners in that lane from Freelancer's public
directory and counts the skills they share. You pick three of those trends,
and from then on that's what it fetches and scores for. Then what counts as a
fit for you — the weights and the Strong and Stretch cut-offs — and your floor:
nothing under $30 an hour or $1,500 fixed gets a proposal. A copywriter picks
her lane and gets her own market. Nobody on that list is ever contacted."**

## 1:00 — Find (switch to Chrome tab 1, the portal)

**"Every morning it pulls the live briefs that fit the lane and scores them.
Here's one: Shopify store rebuild, €9,500. Fit 88, strong. And it tells you why:
Shopify Plus, budget in range, EU client."**

Click **Draft proposal**.

## 1:20 — Proposal (portal, step 2)

**"One page, six parts: hook, approach, deliverables, timeline, investment, next
step. Each part is graded on clarity, relevance, pricing, scope and the call to
action. Refine rewrites the weakest part and keeps whichever version scored higher."**

Click **Refine**, let the grade move. Then click **Approve**. Read the toast:

**"Approved, ready to send. It never sends on its own. I send it from the platform."**

## 1:45 — Track (portal, step 3)

Click **Logistics firm**.

**"After the bid it keeps watching: talking, won, in progress, delivered, paid.
And it flags what's overdue: a follow-up with no reply, a contract not sent, an
invoice not sent."**

Under *From your inbox*, click **Accept** on "Design studio wrote 'let's go ahead'".

**"It reads client replies and proposes the status change. I accept it, or it
doesn't happen."**

## 2:05 — Now the real thing (switch to Chrome tab 2, `:3314/triage`)

**"That was the story. This is the actual software, running on my Mac right
now, on fictional pipeline data plus real briefs."**

Point at the top rows: "Freelancer · 9 hours ago", "4 days ago".

**"These were posted on Freelancer.com today. It pulled 49, scored them, kept
the 10 that fit."**

Click **Command**.

**"One screen tells me what to do now: two proposals written but not sent, one
invoice 19 days overdue, four clients gone quiet."**

Click **Proposal Studio**, pick a scouted gig, press **Build kit**.

**"Graded one-page proposal, saved to the gig card as a PDF."** (Demo mode
renders it in about a second; say: **"With Claude writing it for real it takes
four to nine minutes and comes back with a grade out of 100."**)

Click **Insights**.

**"Reply rate, win rate, time to first reply, and where the money actually
came from. This is the part no gig platform shows you."**

## 2:45 — Close (back to terminal)

```
ls ~/.claude/skills/
```

**"That's the install: a folder and a skill file. Your machine, your AI, your
lane. If you freelance and want to try it, DM me."**

Stop recording.

---

## Rules while recording

- Never open `http://localhost:3313`. That is your real pipeline with real
  client names. Only :3314 (demo.db) and :3315 (portal) are on camera.
- Don't show `.env.local`. `npm run setup -- --market shopify` and `gigos.profile.json` are fine; they hold no secrets.
- If the live Freelancer pull is empty (offline), Discover still shows the 4
  seeded briefs; skip the "posted today" line.
- Three cuts are allowed: after the install, before the real app, before the close.
