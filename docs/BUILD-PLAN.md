# Build plan

What to build, in what order, with which Twilio pieces, and where the risk is.

---

## 1. Architecture

```
   ┌──────────┐   PSTN    ┌───────────────────┐
   │  caller  │──────────▶│  Twilio number    │
   └──────────┘           └─────────┬─────────┘
                                    │ HTTP POST (TwiML)
                                    ▼
                          ┌─────────────────────┐
                          │  your server        │
                          │  POST /twiml        │──▶ TwiML:
                          └─────────┬───────────┘    <Connect><ConversationRelay/>
                                    │
                    ┌───────────────▼──────────────────────────┐
                    │  Twilio Conversation Relay (Twilio cloud) │
                    │   STT  → text ─┐                          │
                    │   TTS  ◀─ text │   turn-taking, barge-in  │
                    └────────────────┼──────────────────────────┘
                                     │  WebSocket, JSON text both ways
                                     ▼
                          ┌─────────────────────┐
                          │  your server        │
                          │  wss://…/ws         │
                          │                     │
                          │  RelaySession       │  one per call
                          │      │              │
                          │  AgentCore ─────────┼──▶ LLM (Groq / Gemini)
                          │      │              │        │ tool calls
                          │      └──────────────┼──▶ tools ──▶ SQLite
                          └─────────────────────┘
```

**Division of labour.** Twilio does everything audio: speech recognition, speech
synthesis, deciding when the caller has finished a sentence, and letting the
caller talk over the agent. Your server never touches an audio frame. It receives
text and sends text, which is why the entire agent can be built and tested with a
keyboard.

**Why Conversation Relay and not Media Streams.** Conversation Relay is the
recommended starting path for exactly this shape of agent: text in, text out, with
turn-taking handled. Media Streams would mean owning µ-law framing, voice activity
detection, streaming TTS chunking and barge-in logic, weeks of work that would
come straight out of the demo's polish, for no gain on a text-in/text-out agent.
Media Streams stays the fallback if Conversation Relay will not speak Arabic
(§5).

**Why not Agent Connect.** It is the recommended path for an agent that already
exists and needs a phone channel. This agent is a phone agent first; Conversation
Relay gives more direct control of the prompt and tools, which is where the
product quality is.

---

## 2. The exact Twilio pieces

| Piece | What it is for | Where it is in the code |
| --- | --- | --- |
| Account, upgraded | Conversation Relay is not available on trial accounts |, |
| One phone number, Voice enabled | The number the caller dials | Console |
| `POST /twiml` webhook | Tells Twilio to open a Conversation Relay session | `src/server.ts` |
| `<Connect action="…/call-ended">` | Receives `HandoffData` when the AI leg ends | `src/twiml.ts` |
| `<ConversationRelay>` | The session: URL, voice, STT, turn-taking | `src/twiml.ts` |
| WebSocket `wss://…/ws` | Text both ways for the length of the call | `src/relay/session.ts` |
| `X-Twilio-Signature` | Proves a request came from Twilio | `src/relay/signature.ts` |

### Conversation Relay attributes used, and why

| Attribute | Value | Reason |
| --- | --- | --- |
| `url` | `wss://…/ws` | Your server. |
| `welcomeGreeting` | Arabic greeting | Answers instantly, before the LLM has thought about anything. Latency hiding that costs nothing. |
| `welcomeGreetingInterruptible` | `speech` | A caller who says "آلو؟" is not ignored. |
| `language` / `ttsLanguage` / `transcriptionLanguage` | `ar-EG` | Explicit: Arabic has no documented default. |
| `ttsProvider` / `voice` | `Google` / `ar-XA-Wavenet-B` | MSA voice, the only Arabic Twilio exposes. |
| `transcriptionProvider` / `speechModel` | `Deepgram` / `nova-3-general` | nova-3 has an Egyptian Arabic model. |
| `interruptible` | `speech` | Callers interrupt. That is the whole point of a phone call. |
| `interruptSensitivity` | `medium` | `high` triggers on the caller's own background noise. |
| `preemptible` | `true` | A new reply replaces one still playing instead of queueing behind it. |
| `reportInputDuringAgentSpeech` | `dtmf` | Keypad input still arrives while the agent talks. |
| `dtmfDetection` | `true` | Press 0 for a human. |
| `applicationReconnect` | `true` | A WebSocket blip does not drop the caller; Twilio reconnects and replays buffered events. |
| `events` | `config-updated` | Prints which provider/voice the call actually landed on, the fastest way to debug Arabic. |

### WebSocket messages used

Inbound: `setup` (call SID, caller), `prompt` (transcript, `last`), `interrupt`,
`dtmf`, `error`, `info`.
Outbound: `text` (streamed tokens, `last` on the final one), `end` (with
`handoffData`).

Handled but not central: `play`, `sendDigits`, `language`, `config`, see
`src/relay/protocol.ts`.

---

## 3. What runs where

| Runs on | What | Cost |
| --- | --- | --- |
| The laptop (16 GB, GTX 1650, plenty; this is a text server) | Node server, SQLite, LLM client | 0 |
| A tunnel (`cloudflared`, no account needed) | Gives Twilio an HTTPS/WSS URL | 0 |
| Twilio | Number, PSTN, STT, TTS, turn-taking | $0.07/min Conversation Relay |
| Groq or Gemini | The LLM | free tier |

The laptop's GPU is irrelevant here. Nothing in this design runs a model locally;
the smallest useful local model would still be worse at Egyptian Arabic than a
free hosted one, and would add a second of latency per turn.

### Money, concretely

- Conversation Relay: **$0.07/min** (Twilio's published voice pricing).
- Upgrading a trial account grants a fresh set of free units including
  **30 Conversation Relay minutes** and 75 voice minutes.
- The hackathon promo code is **$25**, which is roughly 300 more minutes at that
  rate. That is the whole budget, and it has to cover building *and* judges
  calling the number between Feb 4 and Feb 16. Keep demo calls short, and watch
  usage in the Console.

**Watch out:** calling a US Twilio number from an Egyptian mobile is an
international call on your carrier's bill, not Twilio's. That is the real reason
`npm run simulate` exists, build the whole agent by typing, and spend phone
minutes only on the things only a phone can test (the voice, the latency, the
interruptions).

---

## 4. Which LLM

| Option | Free tier | Arabic | Streaming | Verdict |
| --- | --- | --- | --- | --- |
| `mock` (built in) | n/a | n/a | n/a | Build and test only. Deterministic keyword matching. |
| Groq `openai/gpt-oss-120b` | yes, no card | good | yes | **Default recommendation.** Fastest to a natural-feeling call. Replaces `llama-3.3-70b-versatile`, retired 16 Aug 2026. |
| Gemini `gemini-3.5-flash-lite` | yes, 500 req/day | stronger | no (in this client) | Better Arabic, one-piece replies. |
| OpenAI / Ollama | no / local |, | yes | Both supported by the same client; not needed here. |

Model IDs move, and they move out from under you: Groq retired
`llama-3.3-70b-versatile` and `llama-3.1-8b-instant` on 16 Aug 2026. `npm run
models` lists what your key can use; keep the ID in `.env`, not in code. If a
pinned model vanishes mid-demo, the provider asks for the current list, switches
to a working model, and logs it, rather than failing the call.

A phone turn is roughly one request, so 500 requests/day is a few hundred turns, enough to build, not enough to leave running for two weeks of judging. That is a
reason to prefer Groq for the deployed demo and Gemini for writing the prompt.

---

## 5. The Arabic risk

**The single biggest unknown in this build.** Twilio does not publish a list of
languages Conversation Relay accepts. Its documented default-voice table has 40+
languages and Arabic is not among them, so nothing can be left to a default.

Verified from source documents:

- Conversation Relay takes `transcriptionLanguage` / `ttsLanguage` as BCP-47 codes.
- Twilio's TTS list includes Arabic voices: `ar-XA-Standard-A/B/C`,
  `ar-XA-Wavenet-A/B/C/D`, `ar-XA-Chirp3-HD-*` (Modern Standard Arabic), and Polly
  `Hala-Neural` / `Zayd-Neural` (`ar-AE`, Gulf).
- Google STT does **not** support `ar-EG` on the `telephony` model, only on
  `chirp`/`chirp_2`/`chirp_3`/`long`/`short`. Setting `VOICE_STT_PROVIDER=Google`
  without changing the model is a guaranteed failure, which is why `config.ts`
  warns about it.
- Deepgram's own docs list `ar-EG` for nova-3, with dialect coverage described as
  optimised for spoken, dialect-heavy Arabic.

Not verified: that Conversation Relay accepts `ar-EG` end to end.

### The probe (first ten minutes after the account works)

1. Call the number with `VOICE_STT_PROVIDER=Deepgram`, `VOICE_STT_MODEL=nova-3-general`.
2. Watch the server log for the `config-updated` info message, it prints the
   settings the session actually adopted.
3. Say `بكام التيشيرت القطن؟`
   - Transcript arrives in Arabic and the agent answers → done, Deepgram wins.
   - Error `64106` ("parameter not supported by the chosen provider") or empty
     transcripts → next.
4. `VOICE_STT_PROVIDER=Google`, `VOICE_STT_MODEL=long`, restart, call again.
5. Still nothing → `speechModel=short`. Still nothing → §5.1.
6. Listen to the reply. If the voice reads Arabic as if it were English, the TTS
   voice did not take: check `VOICE_TTS_VOICE` against Twilio's voice list and
   read the `config-updated` line.

### 5.1 If Conversation Relay will not do Arabic

`AgentCore` takes text and returns text. Only `src/relay/session.ts` and
`src/twiml.ts` know about Twilio. The fallback is Media Streams:

- Twilio streams µ-law 8 kHz audio both ways.
- Your own STT: Deepgram streaming (free credit on signup), `language=ar-EG`.
- Your own TTS: Google Cloud TTS or ElevenLabs Arabic.
- You write: audio framing, voice activity detection, barge-in, and streaming TTS
  chunks back.

Budget two to three days, and expect the demo to sound slightly worse because the
turn-taking is yours. Do not start here; start with the probe.

---

## 6. Build order

Work that needs no Twilio account comes first, and most of it is already in this
repository.

| Week | What |
| --- | --- |
| now → Dec 22 | **Request the $25 promo code.** No codes are issued Dec 23 – Jan 4. This is the only deadline in December. |
| Week 1 (to Jan 1) | Prompt work with the simulator: get 20 realistic Egyptian calls right. Pick the LLM. Write the video script. |
| Week 2 (to Jan 8) | Account upgraded, number bought, first real call, run the Arabic probe. Fix whatever it finds. |
| Week 3 (to Jan 15) | Voice polish: latency, filler words, interruption feel, the sold-out moment. Record a rough video. |
| Week 4 (to Jan 22) | Record the final video. Write the Devpost description. Public repo, license in the About section. |
| Jan 23–25 | Submit early. Deadline is Jan 26, 03:00 Cairo time, do not plan to work that night. |

---

## 7. What could still go wrong

| Risk | Likelihood | Response |
| --- | --- | --- |
| Conversation Relay rejects `ar-EG` | medium | §5 probe, then Media Streams |
| Free-tier LLM rate limit during judging | medium | Groq for the demo; the client retries on 429; keep replies short |
| Free minutes run out mid-judging | medium | watch the Console, keep the prompt tight, expect judges to call a few times |
| The tunnel URL changes and judges cannot reach the number | low if a named tunnel is used | use a named cloudflared tunnel on a domain you own, not a random quick-tunnel URL |
| Laptop sleeps / reboots during judging | medium | disable sleep, keep it plugged in, or move the server to a free-tier VM before submitting |

---

## 8. Verification log

Checked against primary sources on **21 December 2026**.

| Claim | Source | Status |
| --- | --- | --- |
| Hackathon exists; deadline Jan 25 2027 5pm PST; $30k prizes; Track 1 = the Voice AI Agent | `twilio.devpost.com` | verified |
| Conversation Relay / Agent Connect are not available on trial accounts | `twilio.devpost.com/resources`, Twilio trials docs | verified |
| $25 promo code, request by Jan 22 2027 12pm PT, not fulfilled Dec 23 – Jan 4 | `twilio.devpost.com/resources` | verified |
| Post-upgrade free units include 30 Conversation Relay minutes | Twilio trials docs | verified |
| Conversation Relay is $0.07/min | Twilio voice pricing page | verified |
| `<ConversationRelay>` attribute names and defaults | Twilio docs, ConversationRelay noun reference | verified |
| WebSocket message shapes (`setup`, `prompt`, `interrupt`, `text`, `end`, …) | Twilio docs, websocket-messages | verified |
| Error codes 64101/64106/64107 and what they mean | Twilio docs | verified |
| Arabic TTS voice IDs available in Twilio | Twilio TTS voices page | verified |
| Google STT lacks `ar-EG` on the `telephony` model | Google Cloud STT v2 supported-languages page | verified |
| Deepgram nova-3 lists `ar-EG` | Deepgram's own nova-3 Arabic announcement | verified |
| Conversation Relay accepts `ar-EG` end to end |, | **not verified.** Twilio publishes no language list for Conversation Relay. This is what the first call tests. |
| Whether `ar-XA` (MSA) reads Egyptian colloquial text naturally |, | **not verified.** Needs an ear on a real call. |
| Exact Conversation Relay behaviour when both `language` and per-language providers are set | docs describe precedence, not this combination | **partly verified.** The `config-updated` info message shows the result on the first call. |
