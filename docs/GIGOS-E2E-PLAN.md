# Gigos (Brains&Bots): process map and end-to-end plan

11 Dec 2026. This supersedes the phase list in `GIGOS-BB-PLAN.md`, which stays as the format reference. Each phase is designed in detail only when it starts.

## 1. Process map: from brief to paid

```mermaid
flowchart LR
  subgraph IN[1 · Intake]
    A1[Gig sources<br/>Contra · Upwork · Malt · Freelancer] --> A2[scout_gigs<br/>raw brief]
    A3[Add gig / paste brief] --> A2
  end
  subgraph FIND[2 · Find]
    A2 --> B1[Fit score<br/>lib/reco/score.ts]
    B1 --> B2{Strong / Stretch / Skip}
    B2 -- Skip --> X1[Passed]
    B2 -- Promote --> B3[gigs: sourced → to_bid]
  end
  subgraph PROP[3 · Proposal]
    B3 --> C1[Draft from profile + brief<br/>lib/pitch · Claude]
    C1 --> C2[Grade: clarity · relevance ·<br/>pricing · scope · CTA]
    C2 -- below target --> C3[Refine, keep best] --> C2
    C2 -- at or above target --> C4{Human approves?}
    C4 -- Reject --> C1
    C4 -- Approve --> C5[Freelancer sends on platform<br/>proposal_sent · stamps proposalSentAt]
  end
  subgraph TRACK[4 · Track]
    C5 --> D1[Gmail sync<br/>lib/email]
    D1 --> D2[Status suggestion<br/>pending]
    D2 -- Accept --> D3[in_discussion → won → in_progress → delivered → paid<br/>lib/transitions stamps dates]
    D2 -- Dismiss --> D1
    D3 --> D4[Action queue<br/>follow-up · contract · stalled · invoice]
    D4 --> D3
    C5 -. no reply .-> D5[ghosted / lost / withdrawn<br/>closedReason]
  end
  subgraph LEARN[5 · Learn]
    D3 --> E1[Insights<br/>reply · win · time to reply · earnings]
    D5 --> E1
    E1 --> B1
  end
```

**Human gates** (nothing passes them without a click):
- promoting a gig
- approving a proposal
- sending it, which the freelancer does on the platform
- accepting an inbox suggestion
- every status change

## 2. Where the process works and where it breaks today

| Stage | Engine | Status | Gap |
|---|---|---|---|
| Intake | scrape/, import.ts | ⚠ | The gig-lane feed is thin; titles come through as "Freelancer brief". |
| Find | reco/score.ts | ⚠ | Real gigs show "Unscored": scoring doesn't run on import. |
| Proposal | pitch/* | ✅ / ⚠ | Works, but takes 4–9 minutes and runs only on the Mac (Claude command-line tool). There's no fallback. |
| Approve / send | — | ⚠ | There's no explicit "approved, ready to send" state in the app. |
| Track (inbox) | email/, proposals table | ✅ | — |
| Track (status) | transitions.ts | ✅ | — |
| Action queue | action-queue.ts | ❌ | It doesn't watch won, in_progress or delivered (EVOLUTION #10). |
| Learn | analytics.ts | ⚠ | It reads 0% and "—" on little data; there's no feedback into scoring. |
| Brand / format | app-shell, globals.css | ⚠ | The B&B colours and brand are done. Still missing: the three-column stepper layout, DE/EN, the BBMont font and the logo. |
| Demo safety | — | ❌ | The app shows real client names; there's no demo database. |

## 3. End-to-end plan

Every gate runs: `tsc --noEmit` (with its exit code read) · vitest · reset → seed run · an HTTP smoke against `next dev` using structural markers · an EVOLUTION entry.

### Stage A: demo-safe (about 1 day). Showable to B&B and clients.
| # | Phase | Done when |
|---|---|---|
| A1 | **Demo DB.** `seed-demo.ts` writes about 20 anonymised gigs across every status, 6 months of earnings, 3 inbox suggestions and 2 stored graded proposals. `npm run demo` runs on `demo.db`. | Running it twice gives the same result, and the checksum of `gigos.db` is unchanged. |
| A2 | **Proposal fallback.** Studio serves the stored proposal on timeout or CLI failure; the live build stays available. | A forced CLI failure still shows a graded proposal. |
| A3 | **Score on import + readable labels.** Run reco on import and promotion; derive the client label from the brief. | No "Unscored" and no "Freelancer brief" left in the demo DB. |
| A4 | **Action queue covers the full pipeline.** Rules for won (contract overdue), in_progress (stalled more than N days) and delivered (unpaid more than N days). | Every status that can carry `next_action_due` has a rule that fires, tested. |
| A5 | **Insights with little data.** Below 5 sent proposals, show "Not enough data yet". | Snapshot test. |

### Stage B: the B&B product (2–3 days). The real app in the B&B portal format.
| # | Phase | Done when |
|---|---|---|
| B1 | **Portal frame in Next.js:** `/portal?step=find\|proposal\|track\|connection`, the top bar with stepper, three columns, footer, and the B&B tokens (already in globals). | Smoke checks the `data-col` / `data-step` markers; a 1440×900 screenshot is taken. |
| B2 | **Step Find**, using reco plus triage actions (promote / skip). | Live data renders, and promote writes the status. |
| B3 | **Step Proposal**, using pitch: parts editor, rubric, refine, and **Approve** (new `proposalApprovedAt`, migration). | A live build reaches the target score; Approve is stamped. |
| B4 | **Step Track:** stage bar, timeline, action queue, inbox accept / dismiss. | The transition stamps are tested end to end. |
| B5 | **Step Connection:** real checks (CLI present, Gmail token valid, scraper DB readable), with a timestamp. | Each check can fail and can pass. |
| B6 | **DE/EN dictionary** across the portal. German is marked for native review. | Toggling switches every label; smoke on both. |
| B7 | **Assets:** BBMont, the logo and the approved caption, once received. Retire the old screens or keep them as "Classic". | Decision recorded. |
| B8 | **Ship gate:** the `code-reviewer` agent, then the `qa-runner` agent. | 0 blockers, 0 failures. |

### Stage C: hosted and shareable (about 1 day)
| # | Phase | Done when |
|---|---|---|
| C1 | Turso for the demo DB, Vercel preview, the existing basic-auth gate. | The preview URL loads behind the password. |
| C2 | Hosted AI writer: either stored proposals only, or AI Gateway for live drafting (that's a cost decision). | The decision is recorded, and Studio works on the hosted link. |
| C3 | Production deploy only with a verified preview plus Pranav's explicit OK (`ALLOW_PROD=1`). | — |

### Stage D: the B&B pack (½ day)
- Screens: `BrainsBots_gigos-lead-agent-style_01–04` at 1x and @2x, taken from the **real** portal on the demo DB.
- An Examples & cases card (desktop 1440, mobile 390), a DE/EN walkthrough PDF, `Gigos_demo-path.md` and `CONTENTS.md`. Nothing is sent or published without your OK.

### Stage E: learn loop (later)
- Feed outcomes (won / lost and why) back into the scoring weights.
- A weekly digest of the pipeline and overdue items.
- Multi-user only if B&B sells Gigos to other freelancers. That would need auth, data split per tenant, and GDPR review.

## 4. Decisions needed from you
1. Is Gigos a B&B product or your own product shown as a case? This affects IP, the caption and Stage E.
2. Do Nima and Metin approve the caption?
3. BBMont and the logo files.
4. Hosted AI writer: stored proposals only, or live drafting through AI Gateway (paid)?
5. Retire the old screens after B8?

## 5. Order and estimate
A1 → A4 → A2 → A3 → A5 → B1 … B8 → C → D. That's about **5 working days**, and Stage A alone makes the app safe to demo.
