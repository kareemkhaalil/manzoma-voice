# Manzoma Voice, an Arabic phone agent that answers for a real shop

A customer calls a clothing shop in Damietta, Egypt. The shop has no receptionist.
The phone answers in Egyptian Arabic, says what a shirt costs, tells them the navy
jeans are sold out in their size but the black ones are in stock, takes an order,
and reads back an order number. Every number it says comes from the shop's own
inventory table. It cannot make a price up, because it has no prices of its own.

Built for the [Twilio Voice AI Hackathon](https://twilio.devpost.com/), Track 1
(The Voice AI Agent), with Twilio Conversation Relay.

```
👤 بكام التيشيرت القطن؟
🤖 تيشيرت قطن رجالي بـتلاتمية وخمسين جنيه، ومتاح. عايز أحجزهولك؟

👤 عندكوا بنطلون جينز مقاس ٣٢ كحلي؟
🤖 بنطلون جينز رجالي بـسبعمية وخمسين جنيه، بس مقاس ٣٢ باللون كحلي خلص.
   المتاح مقاسات ٣٠، ٣٤، ٣٦، ٣٨.

👤 طيب عايز أحجز تيشيرت قطن مقاس L أبيض
🤖 تيشيرت قطن رجالي بـتلاتمية وخمسين جنيه، ومتاح. عايز أحجزهولك؟

👤 استلام من المحل، اسمي كريم وتليفوني ٠١٠٠٠٠٠٠٠٠٠
🤖 الطلب رقم MNZ-000003، الإجمالي تلاتمية وخمسين جنيه. هنكلمك للتأكيد.
```

## Why this is worth building

Millions of small shops in Egypt take orders on a phone that nobody can answer
while they are serving a customer. A missed call is a lost sale, and the caller
has no way to check a price at 10pm.

This agent runs against the shop's existing product and stock data, so it answers
with the truth as of that minute, and it writes the order back where the shop can
see it.

The data model is not a toy. It is shaped like the inventory in
[Manzoma](https://manzoma.online), the offline-first POS/ERP the author built and
runs in two Egyptian shops: products, a size × colour variant matrix, stock per
variant, prices in EGP, and the Egyptian trading week. **The voice agent is new
work for this hackathon.** It is not a shipped Manzoma feature, and no real
merchant's data is in this repository, the seed shop is synthetic demo data.

## How it works

```
   caller
     │  PSTN
     ▼
 Twilio phone number
     │  POST /twiml            → TwiML: <Connect><ConversationRelay>
     ▼
 Twilio Conversation Relay  ── STT (Deepgram nova-3, ar-EG)
     │                          TTS (Google ar-XA)
     │  wss://  text in / text out
     ▼
 this server (Node + TypeScript)
     │
     ├── AgentCore ──── LLM turn (tool calling)
     │        │
     │        └── tools: search_products, check_stock, get_shop_hours,
     │                  create_order, get_order_status, handoff_to_human
     │
     └── SQLite (WebAssembly): products, variants (size×colour), stock,
         shop_hours, orders
```

Twilio owns the audio: speech recognition, speech synthesis, turn-taking and
barge-in. This server only ever sees text, which is why the whole agent can be
developed and tested without a phone (see `npm run simulate`).

## Requirements

- **Node.js 20, 22 or 24** (pinned as `>=20 <26` in `package.json`).
- Nothing else. No C++ compiler, no Visual Studio Build Tools, no Python, no
  node-gyp. Every dependency is pure JavaScript or WebAssembly, including SQLite.

That last point is deliberate. The first version of this repo used
`better-sqlite3`, a native module: it works until the day no prebuilt binary
exists for your Node version, and then `npm install` drops into `node-gyp` and
fails on a machine without a C++ toolset. SQLite here is `node-sqlite3-wasm`,
the same SQLite compiled to WebAssembly with direct file access, so a fresh
clone installs the same way on Windows, macOS and Linux.

## Quick start: no Twilio account, no API key

```bash
npm install
npm run simulate
```

That runs the real agent, the real tools and the real database, with a
deterministic offline brain (`LLM_PROVIDER=mock`) so nothing is needed but Node.
Try:

- `بكام التيشيرت القطن؟`, price from the catalogue
- `عندكوا بنطلون جينز مقاس 32 كحلي؟`, a size that is genuinely sold out
- `عايز أحجز تيشيرت قطن مقاس L أبيض`, then `استلام من المحل، اسمي كريم`
- `المحل مفتوح دلوقتي؟`, hours, computed in Cairo time

Other entry points:

```bash
npm test                       # 32 tests: data, agent, LLM client, HTTP endpoint, transport
npm run simulate -- --script   # fixed conversation, for CI
npm run seed                   # rebuild the shop data
```

## Try it in a browser

```bash
npm run dev
```

Then open **http://localhost:3000/playground**

Type like a caller. Under every reply you get the tools that fired on that turn,
with their arguments and what they returned:

```
check_stock({"product_id":3,"size":"32","color":"كحلي"})  →  in_stock: false  name_ar: بنطلون جينز رجالي
```

That trace is the point. It is how you see the agent doing work rather than
guessing, and it is the fastest way to tell a wrong answer from a wrong tool call.

The page posts to `/api/playground/turn`, which is a thin wrapper around the same
`AgentCore`, the same six tools and the same SQLite file the phone line uses. Both
the phone path and this page build their conversation through one factory
(`src/agent/runtime.ts`), so they cannot drift apart: what you read here is what a
caller hears. It needs no Twilio credentials, and it keeps working once Twilio is
configured.

It exists because an Arabic speaker cannot read Arabic transcripts in a Windows
console, where the characters come out as boxes or mojibake. The terminal
simulator is still there for CI and for `--text` one-liners; the browser is for
reading and for showing.

## Running it on a real phone

1. **Upgrade your Twilio account.** Conversation Relay does not exist on trial
   accounts. A hackathon promo code covers this; see `docs/SUBMISSION-CHECKLIST.md`.
2. **Buy a number** with Voice enabled (a US local number is fine and its first
   month is free after upgrading; callers in Egypt pay their own international rate).
3. **Expose the server.** Any HTTPS tunnel works:
   ```bash
   cloudflared tunnel --url http://localhost:3000     # no account needed
   ```
4. **Configure.** Copy `.env.example` to `.env` and set `PUBLIC_HOST` to the tunnel
   host (no `https://`, no trailing slash).
5. **Start.** `npm run dev`
6. **Point the number at it.** Twilio Console → Phone Numbers → your number →
   Voice configuration → *A call comes in* → Webhook → `https://<PUBLIC_HOST>/twiml`
   → HTTP POST.
7. **Call it.** Say `بكام التيشيرت القطن؟`

`http://localhost:3000/dashboard` shows calls and orders as they land.

## Configuration

| Variable | Default | What it does |
| --- | --- | --- |
| `PUBLIC_HOST` |, | Host Twilio reaches you on. Required for real calls. |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` |, | Only needed for signature validation. |
| `VOICE_LANG` | `ar-EG` | BCP-47 language for both STT and TTS. |
| `VOICE_STT_PROVIDER` | `Deepgram` | `Deepgram` or `Google`. |
| `VOICE_STT_MODEL` | `nova-3-general` | Google cannot do `ar-EG` on `telephony`; use `long`. |
| `VOICE_TTS_PROVIDER` | `Google` | `Google`, `Amazon` or `ElevenLabs`. |
| `VOICE_TTS_VOICE` | `ar-XA-Wavenet-B` | Any voice ID from Twilio's TTS list. |
| `WELCOME_GREETING` | Arabic greeting | Spoken the moment the call connects. |
| `LLM_PROVIDER` | `mock` | `mock`, `groq`, `gemini`, `openai`, `ollama`. |
| `LLM_MODEL` | provider default | Override the model ID. |
| `GROQ_API_KEY` / `GEMINI_API_KEY` / `OPENAI_API_KEY` |, | The key, under the name your provider's dashboard uses. |
| `LLM_API_KEY` |, | Same key under a generic name, for any provider or a custom endpoint. Set only one; the provider's own name wins. Not needed for `mock`. |
| `MAX_TOOL_ROUNDS` | `4` | LLM↔tool round trips per caller turn. |
| `VALIDATE_WEBHOOK` / `VALIDATE_WS` | `false` | Turn on `X-Twilio-Signature` checks. |

## Choosing a brain

`mock` is offline and deterministic, good for building, useless for a demo.

For a real call, two free options:

- **Groq** (`LLM_PROVIDER=groq`, `GROQ_API_KEY`, model `openai/gpt-oss-120b`):
  very fast, free tier, OpenAI-compatible, streams tokens so the caller hears the
  first word sooner.
- **Gemini** (`LLM_PROVIDER=gemini`, `GEMINI_API_KEY`, model
  `gemini-3.5-flash-lite`): free tier, stronger Arabic. Does not stream here, so
  replies land in one piece.

**Model IDs get retired, and this app assumes that.** Groq shut down
`llama-3.3-70b-versatile` and `llama-3.1-8b-instant` on 16 August 2026, so an
older copy of this repo fails with a 404 that reads like a bad API key. The
default here is their stated replacement, `openai/gpt-oss-120b`. If a model you
pinned disappears, the app asks the provider what it actually has, switches to a
working one, logs the change, and finishes the call instead of dying mid-turn. To
see what your key can use right now:

```bash
npm run models
```

or open `https://api.groq.com/openai/v1/models` with your key. Pin a model with
`LLM_MODEL` only when you need a specific one.

The key goes in the variable your provider's dashboard calls it. `LLM_API_KEY`
works too, for any of them. Set one, not both, if you set both, the provider's
own name wins. A missing key fails with an error that names every variable that
would have worked, rather than one you did not set.

Both rate-limit. The client retries on 429 rather than dropping the caller, but a
free tier is a free tier: if a demo call gets throttled, that is why. Run
`npm run models` to list what your key can actually use, model IDs change.

## The Arabic problem

Arabic is not one of Conversation Relay's documented default languages, so every
voice setting is written out explicitly in `src/twiml.ts` instead of relying on a
default. What is verified and what is not:

- **Verified from Twilio's docs:** Conversation Relay accepts `transcriptionLanguage`
  and `ttsLanguage` as BCP-47 codes; Google TTS exposes Arabic voices
  (`ar-XA-Standard-*`, `ar-XA-Wavenet-*`, `ar-XA-Chirp3-HD-*`); Google's STT does
  **not** support `ar-EG` on the `telephony` model; Deepgram's own documentation
  lists `ar-EG` for nova-3.
- **Not verified:** that Conversation Relay accepts `ar-EG` end to end on either
  provider. Twilio does not publish a language list for Conversation Relay itself.
  The first real call answers this in ten seconds, see
  `docs/BUILD-PLAN.md` § *The Arabic risk* for the exact probe and the fallback.

Because the speech layer is Twilio's, a bad answer here does not invalidate the
agent: `AgentCore` takes text and returns text, so swapping Conversation Relay for
Media Streams plus your own STT/TTS changes one file, not the product.

## What works, what is stubbed

**Works** (covered by `npm test`, which runs on Windows, macOS and Linux with no
compiler): Arabic text normalisation and product search;
stock lookup across the size × colour matrix; sold-out detection; Cairo-time
opening hours; transactional order writing that refuses to over-sell; the agent's
tool loop; the streaming OpenAI-compatible LLM client; TwiML generation; the
Conversation Relay session including interrupts, DTMF and caller silence.

**Stubbed or absent:** no real merchant data (synthetic seed); no payment; no SMS
confirmation to the customer; `handoff_to_human` ends the AI leg and records the
reason but does not dial a real extension; no auth on `/dashboard`; English is
handled by the prompt only, not by switching Twilio's language mid-call.

## Layout

```
src/
  app.ts                 every HTTP route: /twiml, /call-ended, /health,
                         /dashboard, /playground, /api/playground/turn
  server.ts              binds the app, adds the Conversation Relay WebSocket
  twiml.ts               the <ConversationRelay> TwiML, all Arabic settings explicit
  config.ts              every env var, in one typed place
  relay/
    session.ts           one phone call: turns, interrupts, silence, handoff
    protocol.ts          Twilio's WebSocket message types
    signature.ts         X-Twilio-Signature validation
  agent/
    agent.ts             AgentCore: transport-agnostic tool-calling loop
    runtime.ts           the one place a conversation is created (phone + page)
    prompt.ts            the Egyptian Arabic system prompt
    llm/                 mock, OpenAI-compatible (streaming), Gemini
  playground/
    page.ts              the /playground page: RTL, no build step, no CDN
    handler.ts           POST /api/playground/turn: session store + tool trace
  tools/                 the six tools the agent can call
  data/                  schema, seed shop, queries, Arabic normalisation
docs/
  BUILD-PLAN.md          architecture, Twilio pieces, risks, timeline
  DEMO-SCRIPT.md         the 3-minute video, call by call
  SUBMISSION-CHECKLIST.md Devpost requirements and deadlines
```

## Troubleshooting

**`npm install` fails while building a native module.** You are on an old copy of
this repo. The symptom is `better-sqlite3`, `node-gyp`, `prebuild-install`, or a
message about `MSB8020` / "Microsoft Visual C++ Redistributable" / "gyp ERR!
find VS". Nothing in this project compiles anything any more: run
`npm install` again from the current `package.json` and it will not happen. If
you have a stale `package-lock.json` from before, delete it and reinstall.

**`unable to open database file` on the first run.** The `data/` directory was
missing or not writable. The app creates it and retries once; if it still fails,
check that the folder the repo sits in is writable (Windows: not inside
`Program Files` or a OneDrive folder that is still syncing).

**`npm run simulate` prints `$'
': command not found` or similar.** The checkout
has Windows line endings on the shell scripts. `git config --global core.autocrlf
input` and re-clone, or run the TypeScript directly: `npx tsx scripts/simulate.ts`.

**The agent answers but the caller hears nothing on a real call.** Check the
`config-updated` line in the server log: it prints the STT/TTS settings the
Conversation Relay session actually adopted. A wrong voice ID ends the session
with error 64106 rather than silence, so silence is usually a tunnel problem, confirm `PUBLIC_HOST` matches the URL Twilio is posting to.

**`npm test` finds no tests.** It cannot: `npm test` runs the explicit file
`tests/run.ts` through `tsx`, with no glob expansion, so it behaves identically
in PowerShell, cmd and bash.

## Security

**Never put a real API key in a chat, a commit, an issue or a screenshot.** Not to
me, not to a teammate, not in a bug report. Keys belong in `.env`, which is
gitignored, check before you paste: `git status` should never list `.env`. If a
key does leak into a commit, a gist or a chat, rotate it at the provider
immediately; deleting the message does not un-leak it, and a key that reached a
public repository should be treated as compromised within minutes. This is also
why the demo video should not show a terminal with `.env` open.

The TwiML webhook and the WebSocket both accept an `X-Twilio-Signature` check,
off by default so a tunnel URL mismatch cannot block your first call. Turn both on
before you submit:

```env
VALIDATE_WEBHOOK=true
VALIDATE_WS=true
```

`/dashboard` has no authentication. It is a local debugging view; do not expose it
publicly. The agent never reads a caller's card details and stores only the name
and phone number a caller volunteers.

## License

MIT, see `LICENSE`.
