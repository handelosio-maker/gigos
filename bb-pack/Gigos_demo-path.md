# Gigos: 3-minute demo

**Gigos is a proposal bot for freelancers.** It finds gigs, drafts proposals, follows up, and tracks each gig until it is paid. The freelancer approves every proposal.

**Open it:** double-click `portal/index.html` (Chrome, at 1440×900 or larger). Everything runs in the browser on sample data. Nothing is sent, and no account is needed. **Done** resets the sample data.

## Click path

| # | Do | Say |
|---|---|---|
| 1 | **Find.** Skincare brand is selected. Point at the fit ring (88, Strong) and at "How the fit is scored". | "Every new brief is scored against your skills, budget, platform and past results, so you only bid where you can win." |
| 2 | Click **Draft proposal**. | "The bot writes a one-page proposal in six parts from your profile and the brief." |
| 3 | **Proposal.** Click part 1, Hook, and edit a word. Click **Save**, then **Refine**. | "Each part is graded on clarity, relevance, pricing, scope and call to action. Refine rewrites the weakest parts and keeps the better version." |
| 4 | Click **Approve**. Read the toast aloud. | "Nothing goes out on its own. You approve it and send it from the platform." |
| 5 | **Track.** Click **Logistics firm** in the list. | "After the bid, the bot keeps watching the gig: talking, won, in progress, delivered, paid." |
| 6 | Point at **Next actions**. | "It flags what is overdue: a follow-up with no reply, a contract not sent, an invoice not sent." |
| 7 | Under **From your inbox**, click **Accept** on "Design studio wrote 'let's go ahead'". | "It reads client replies and proposes the status change. You accept it, or it does not happen." |
| 8 | **Connection.** Click **Run check** on AI writer. | "Inbox, gig sources and AI writer are all swappable. Changing one never deletes your gigs or proposals." |
| 9 | Switch **DE**. | "German and English throughout." |

## What is real and what is sample

- **Sample:** every client (anonymised labels), every number on the screen (14 sent, 36%, €4.8k, pipeline value, grades), the connection checks, and the drafted proposal text.
- **Real, in the Gigos app (Next.js, same repo):** fit scoring (`lib/reco`), proposal writing and grading with a refine loop (`lib/pitch`), status stamping (`lib/transitions`), the action queue (`lib/action-queue`), and Gmail-to-status suggestions (`lib/email`). Wiring this portal to those engines is the next build (`docs/GIGOS-BB-PLAN.md`, P2–P6).

## Live app demo (the real Gigos, fictional data)

**Start it:** in the gigos folder, run `npm run demo`, then open http://localhost:3314. Each start resets the demo to a fresh state: 12 fictional pipeline gigs, plus about 10 live Freelancer.com projects in Discover (pulled at start; skipped if offline). Your real data (`gigos.db`, port 3313) is never touched.

| # | Do | Say |
|---|---|---|
| 0 | **Discover.** Point at the Freelancer gigs posted hours ago. | "These are real projects posted on Freelancer.com today. Gigos pulled them and scored each one for my stack and budget." |
| 1 | **Command.** | "One screen tells you what to do now: send the ready proposals, chase the unpaid invoice, nudge the silent clients." |
| 2 | Point at **Atlas Journal · Delivered, not paid**. | "Gigos watches the gig all the way to payment, not just to the bid." |
| 3 | **Board.** | "Every live gig, from to bid to won. Done and closed are in the tray below." |
| 4 | **Proposal Studio.** Pick a scouted gig and press **Build kit**. | "A graded one-page proposal in about a second, saved to the gig card." (In demo mode it's a template; the live version writes it with Claude in 4–9 minutes.) |
| 5 | **Insights.** | "Reply rate, win rate, earnings and where you win. This is what actually wins work." |
