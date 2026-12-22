# GigOS launch — LinkedIn posts

Three posts, one week apart. Video goes on post 1. No links in the body; the
install command and the repo go in the first comment once the repo is public.
Angle brackets are things only you can fill in: do not post a bracket.

Posting window: Tue/Wed/Thu, 07:30–09:00 Berlin.

---

## Post 1 — Launch (with the video) · F7 number-first ledger

49 briefs pulled from Freelancer.com at 18:23 tonight.

10 passed the fit score. 1 got a proposal. 0 were sent by a robot.

That's GigOS, and after <N> months of running it on my own freelance pipeline I'm putting it out.

It is not an app. There is no sign-up and no dashboard in someone else's cloud. It's a skill: one terminal command installs it on your machine, and the AI you already have runs it. Claude Code if you pay for that. Ollama or LM Studio if you'd rather nothing left your laptop.

What it does, in order:

Reads a file where you wrote what you bid on. Mine says Next.js, Shopify, dashboards, nothing under $30 an hour. A copywriter deletes my lines and writes hers.

Pulls the live briefs that match and scores each one. 88 strong, 61 stretch, 34 skip, with the reason next to the number.

Writes a one-page proposal in six parts and grades it on clarity, relevance, pricing, scope and the call to action. Refine rewrites the weakest part and keeps whichever version scored higher.

Then it watches the gig until it's paid. Follow-up with no reply after 12 days, contract not sent, invoice 19 days overdue: those show up on one screen every morning.

The rule I will not break: it never sends anything. I approve, I send from the platform.

Built it because I lost a €4k gig in July to a proposal that sat finished in a folder for a week. The expired-before-you-bid counter on the Insights page is there to shame me.

The 3-minute walkthrough is in the video. If you freelance and want to run it on your own lane, send me a DM.

What's the step in your pipeline that quietly loses you the most money: finding, proposing, or chasing?

P.S. Install command and repo in the first comment.

(≈1,750 chars)

---

## Post 2 — "No app, just a skill" · F10 contrarian

$29 a month is the going rate for a freelancer CRM.

$0 is what GigOS costs me to run, and it writes the proposals too.

The difference isn't generosity. It's where the software lives.

Every freelance tool I've paid for since 2019 had the same shape: my clients, my rates, my half-written proposals, uploaded to a SaaS that could raise the price, get acquired, or shut the API I'd built on. Three of them did one of those.

So I built GigOS the other way round. It's a skill, not a service.

A skill means: a folder on your machine, a SQLite file, and a short instructions file your AI reads. You type "find me gigs" or "write a proposal for the Shopify brief" in Claude Code, and it knows what to do because the skill tells it how.

No account. No server of mine. No API key. The model that writes your proposals is the subscription you already pay for, or a local model if you run one. Change one line in a config file and it switches. A paid tier for more lanes is coming; the free skill stays free and local.

The part people miss: this also means it bends to your domain. GigOS has no idea whether you're a developer, a designer or a translator. It reads gigos.profile.json: one lane, three trends from that lane's top earners, a floor. Mine says Shopify. Yours will be different, and nothing else changes.

It took me <N> weekends to get here and 257 tests to trust it with my real pipeline.

I think most "freelancer software" will end up like this: a skill you install, not a tab you pay for. Keen to be wrong.

Which tool would you move to your own machine first if you could?

(≈1,420 chars)

---

## Post 3 — Your AI, your machine · F17 one-variable comparison

Same brief, same proposal prompt, two brains.

Brain one: Claude Code, the subscription I already pay for. <X> minutes, graded <A>/100.
Brain two: <Ollama model> on my MacBook, no internet. <Y> minutes, graded <B>/100.

The proposal engine didn't change. One environment variable did: GIGOS_LLM=claude or GIGOS_LLM=ollama.

That was the whole point of the last build on GigOS. A freelancer's pipeline is the most private file they own. Client names, what they charge, who ghosted them, which proposal lost. I didn't want "upload it to our AI" to be the price of using the tool.

So the rule is: the model is yours to choose, and the data never moves. Claude Code, Ollama, LM Studio, llama.cpp, anything with an OpenAI-shaped endpoint. The local ones are slower and score a bit lower on the pricing section, which is what you'd expect. They also work on a train with no signal.

Honest caveat from my own numbers: for anything above a €5k fixed brief I still let Claude write the first draft. The grade gap is real. For the daily follow-ups and status reads, the local model is more than enough.

The second thing this unlocked I hadn't planned: because GigOS is a skill and not an app, "control your PC" is already there. It opens the PDF, it reads the inbox you connected, it runs the morning pull on a schedule. The freelancer stays the only one who presses send.

Run the <X>-vs-<Y> comparison on your own machine and tell me what you get. Install command is in the comments.

Which would you trust with your client list: a local model you can't fully see, or a hosted one you can't fully control?

(≈1,560 chars)

---

## First comment (under each post)

Install (Mac/Linux, needs Node 20+ and git):

curl -fsSL https://raw.githubusercontent.com/Pranav-Patil-Solutions/gigos/main/scripts/install.sh | bash

Repo: github.com/Pranav-Patil-Solutions/gigos · Nothing is sent on your behalf, ever.

---

## Before posting

- Fill every <bracket>. Post 3 needs a real timed run of both backends; do not
  guess the minutes or the grades. If you have no local model installed, hold
  post 3 or rewrite it around the env switch alone.
- The "€4k gig in July" line in post 1 is a placeholder for a real loss from
  your pipeline. Swap in the true amount and month, or cut the paragraph.
- "Three of them did one of those" in post 2: true only if you can name the three
  tools privately. Otherwise write what actually happened.
- Run `/linkedin-humanizer --mode audit` on the final text once the brackets
  are filled.
