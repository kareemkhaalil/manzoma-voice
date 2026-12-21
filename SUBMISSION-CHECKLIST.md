# Devpost submission checklist

Sources: the hackathon page, the Official Rules and the Resources tab at
`twilio.devpost.com`, read on 21 December 2026. Rules change; if anything here
disagrees with the site, the site wins.

---

## The two dates that actually matter

**Submission deadline: 25 January 2027, 5:00 pm PST.**
That is **26 January 2027, 03:00 in Cairo**. If you plan to "submit on the 25th",
you will be working at 3am or you will miss it. Treat 24 January as the deadline.

**Promo code request: by 22 January 2027, 12:00 pm PT** (22:00 Cairo) — but
request it **now**, because Twilio is not issuing codes between **23 December and
4 January**, and processing takes about three business days. A request made on
22 December should land before the freeze. A request made on 23 December waits
two weeks.

Winners announced 19 February 2027, 2:00 pm PT.

---

## Do this first, in order

- [ ] **Request the $25 promo code.** Credit request form, linked from the
      hackathon's Resources tab. One per entrant, first come first served, and a
      request is not a guarantee — which is another reason to do it today.
- [ ] **Create the Twilio account** (free, no card) at `twilio.com/try-twilio`.
- [ ] **Register on Devpost** and join the hackathon, so you are on the update list.
- [ ] **Upgrade the account with the promo code.** Billing → Add more funds →
      Redeem promo code. Conversation Relay does not exist on a trial account;
      until you upgrade, nothing in this repository can answer a phone.

---

## Eligibility

- [x] Egypt is not on the excluded list (Brazil, Quebec, Russia, Crimea, Cuba,
      Iran, North Korea, and other comprehensively sanctioned countries).
- [x] Open to individuals at least the age of majority where they live; Egypt's
      is 21.
- [ ] **The project must be new, or significantly modified during the submission
      period** (1 Dec 2026 – 25 Jan 2027). This voice agent is new work. Say so
      plainly in the description, and keep the Manzoma POS described as what it
      is: the source of the data model, not the submitted project.
- [ ] Nothing in the project may have had financial support from Twilio.

---

## What must be public

- [ ] **Public repository** on GitHub/GitLab/Bitbucket.
- [ ] **An open-source licence file, visible at the top of the repo page.** In
      GitHub that means it shows in the About panel — push `LICENSE` and GitHub
      detects MIT automatically. A licence buried in a subfolder does not count.
- [ ] **The repository contains everything needed to run it**: source, the seed
      data, instructions. No missing `.env`, no private dependency.
- [ ] **Demo video on YouTube, set to Public** (not Unlisted), under three minutes.
- [ ] **A phone number judges can dial**, or a trigger for an outbound call. If
      anything is behind a login, provide credentials.

## What the video must show

- [ ] A live call working **in the first 10–15 seconds**.
- [ ] Under 3:00. Judges are not required to watch past it.
- [ ] Footage of the project actually running.
- [ ] No third-party trademarks, and no copyrighted music, unless you have
      permission. (Careful with background music in the shop, and with any logo
      that is not yours.)
- [ ] **English translation.** All submission material must be in English, or
      accompanied by an English translation — the video included. Burn in English
      subtitles.

## What the text description must cover

What it does, who it is for, and how it uses Twilio. A draft is at the bottom of
this file.

---

## The part people forget: it has to stay up

> "The Entrant must make the Project available free of charge and without any
> restriction, for testing, evaluation and use by the Sponsor, Administrator and
> Judges until the Judging Period ends."

Judging runs **4–16 February 2027**. So from submission until 16 February:

- [ ] The Twilio number stays live and does not expire.
- [ ] The server stays running. A laptop that sleeps is a dead demo.
- [ ] The tunnel URL stays stable. Use a **named** `cloudflared` tunnel on a
      subdomain of a domain you own (you already have `manzoma.online`) rather
      than a random quick-tunnel URL that changes on every restart.
- [ ] There are Conversation Relay minutes left. You get 30 free after upgrading
      and roughly 300 more from the $25 code, at $0.07/min. Judges calling three
      times for two minutes each is six minutes; forty judges doing that is not.
      Watch the Console, and consider moving the server to a free-tier VM with a
      fixed address before you submit.
- [ ] The agent answers even when the LLM is rate-limited. It retries, then says
      something honest. Test that path once.

---

## Submission-day checks

- [ ] Dial the number from a phone that is not yours. Egyptian mobiles on the same
      network as the server can hide routing problems.
- [ ] Say something the agent should not know, and confirm it does not invent an
      answer.
- [ ] Confirm the repo has no `.env`, no API keys, no real phone numbers, and no
      real customer data. `git log -p | grep -i -E "sk-|key=|token"` is a blunt
      but useful check.
- [ ] Read the description once for claims you cannot defend. Cut them.
- [ ] Submit at least 24 hours early. The form can be edited after submitting,
      but only before the deadline.

---

## Draft description (English, paste and adjust)

> **Manzoma Voice — the shop answers its own phone**
>
> A small clothing shop in Damietta, Egypt has no receptionist. When a customer
> calls after closing to ask whether the navy jeans come in 32, nobody picks up,
> and the sale is gone.
>
> Manzoma Voice answers that call in Egyptian Arabic. It tells the caller the
> price, checks whether their size and colour are actually in stock, says when the
> shop is open, and takes an order — then reads back an order number and the
> total.
>
> The agent has no prices of its own. Every answer comes from the shop's SQLite
> database through six tools: product search, stock lookup across a size × colour
> matrix, opening hours computed in Cairo time, order creation inside a
> transaction, order lookup, and a handoff to a human. If stock is short the order
> does not exist, and the agent says so instead of promising it. It also knows when
> to give up: complaints and tailoring requests go to a person.
>
> Twilio Conversation Relay carries the voice — speech recognition, synthesis,
> turn-taking and barge-in — so the server only ever exchanges text. That is what
> made the project buildable solo: the whole agent can be developed and tested with
> a keyboard, and phone minutes are spent only on the parts a phone can prove.
> Arabic is the hard part. Conversation Relay has no documented default for it, so
> every voice setting — BCP-47 `ar-EG`, Deepgram nova-3 for speech recognition,
> Google `ar-XA` for speech — is pinned explicitly, and the first real call was a
> deliberate test of whether that combination works.
>
> The data model comes from Manzoma, an offline-first POS/ERP running in two
> Egyptian shops. The voice agent is new work built for this hackathon; the seed
> shop in the repository is synthetic demo data, not a merchant's real records.
>
> Stack: Node + TypeScript, Twilio Conversation Relay, an LLM with tool calling,
> SQLite. Runs on a laptop.

---

## Housekeeping

- Multiple submissions are allowed, but each must be substantially different.
- Prizes are cash (Track 1: $7,500 / $3,000; Honorable Mentions $1,500). Expect
  an affidavit and a US tax form (W-8BEN for a non-US winner) before payment, and
  have a way to receive USD ready — PayPal, nsave or a bank account.
- Winners must respond within ten business days of the 19 February announcement.
