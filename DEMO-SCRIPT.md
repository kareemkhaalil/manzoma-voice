# The three-minute video

Judges are told to stop at 3:00 and to expect a live call in the first 10–15
seconds. So the video opens mid-call. No logo, no title card, no "hi I'm Kareem".

Everything below is spoken Egyptian Arabic, with the English subtitle to burn in.
The submission must include an English translation of the video, so the subtitles
are not optional.

Total: **2:50**.

---

## Cast and setup

- Phone A: calls the Twilio number, on speaker.
- Phone B (or a camera): records phone A. Do not try to record call audio from
  inside the phone — screen recording captures the microphone, not the call.
- Laptop: `npm run dev` running, `http://localhost:3000/dashboard` open in a
  browser tab, ready to screen-record.
- Quiet room. The agent's own voice will be the loudest thing in the recording.
- Say the lines as a real customer would: slightly impatient, not theatrical.

Rehearse the whole thing twice before recording. The first take always has a
5-second pause where you are waiting for the agent and it is waiting for you.

---

## 0:00 – 0:12 · Cold open: a real call, already in progress

**On screen:** phone A, call connected, timer visible. Caller's voice.

| | Arabic | English subtitle |
|---|---|---|
| 👤 | بكام التيشيرت القطن؟ | How much is the cotton t-shirt? |
| 🤖 | تيشيرت قطن رجالي بـتلاتمية وخمسين جنيه، ومتاح. عايز أحجزهولك؟ | The men's cotton t-shirt is 350 pounds, and it's in stock. Want me to hold one? |

**Overlay, small, bottom left:** `Al Nour Clothing — Damietta, Egypt · 9:40pm`

No narration yet. The point of these twelve seconds is that the judge hears a
real phone call answer in Egyptian Arabic before they know what they are watching.

---

## 0:12 – 0:30 · What this is

**On screen:** cut to the dashboard, calls and orders visible, then back to phone A.

**Voice-over (record in English, or subtitle it):**

> This is a shop with no receptionist. The phone answers itself, in Egyptian
> Arabic, from the shop's own inventory — prices, sizes, stock, opening hours —
> and it can take an order.

**On screen:** `Track 1 · The Voice AI Agent · Twilio Conversation Relay`

---

## 0:30 – 1:05 · Call 1: the answer has to be true

**On screen:** phone A, dashboard as picture-in-picture.

| | Arabic | English subtitle |
|---|---|---|
| 👤 | عندكوا بنطلون جينز مقاس ٣٢ كحلي؟ | Do you have the jeans in 32, navy? |
| 🤖 | بنطلون جينز رجالي بـسبعمية وخمسين جنيه، بس مقاس ٣٢ باللون كحلي خلص. المتاح مقاسات ٣٠، ٣٤، ٣٦، ٣٨. | The men's jeans are 750 pounds, but 32 in navy is sold out. I have 30, 34, 36 and 38. |
| 👤 | طيب مقاس ٣٤ كحلي؟ | What about 34 in navy? |
| 🤖 | أيوه متاح، تلاتة قطع. | Yes, three left. |

**Voice-over:**

> The navy 32 is genuinely zero in the database. The agent has no prices of its
> own to make up — every number it says is a query.

*If it is easier to record: this is the moment to show the dashboard order table
filling in, which proves the same database is behind both screens.*

---

## 1:05 – 1:45 · Call 2: it does the work

**On screen:** phone A. Cut to dashboard at 1:35.

| | Arabic | English subtitle |
|---|---|---|
| 👤 | عايز أحجز تيشيرت قطن مقاس L أبيض | I want to order the cotton t-shirt, size L, white |
| 🤖 | تيشيرت قطن رجالي بـتلاتمية وخمسين جنيه، ومتاح. عايز أحجزهولك؟ | 350 pounds, and it's in stock. Shall I hold it? |
| 👤 | أيوه، استلام من المحل. اسمي كريم وتليفوني ٠١٠٠٠٠٠٠٠٠٠ | Yes, pickup from the shop. My name is Kareem, my number is 01000000000. |
| 🤖 | الطلب رقم MNZ-000003، الإجمالي تلاتمية وخمسين جنيه. هنكلمك للتأكيد. | Order MNZ-000003, 350 pounds total. We'll call you to confirm. |

**On screen (1:35):** the dashboard, the new row appearing with that order number.

**Voice-over:**

> The order is written in a transaction, and stock comes down with it. If the
> stock were short, the order would not exist and the agent would say so — it
> cannot promise something the database refused.

---

## 1:45 – 2:10 · Call 3: the part that makes it feel like a phone call

**On screen:** phone A. This is the interruption take — do it live, do not fake it.

| | Arabic | English subtitle |
|---|---|---|
| 👤 | المحل مفتوح لحد امتى؟ | How late are you open? |
| 🤖 | احنا فاتحين دلوقتي، بنقفل الساعة حداشر بالليل، وكمان عندنا توصيل… | We're open now, we close at 11pm, and we also deliver— |
| 👤 | **لا لا خلاص، شكراً** *(talking over the agent)* | No no, that's fine, thanks. |
| 🤖 | *(stops immediately)* تحت أمرك. | Understood. |

**Voice-over:**

> Callers interrupt. The agent stops mid-sentence and gives up the floor, because
> Twilio handles the barge-in and the server cancels the reply it was streaming.

---

## 2:10 – 2:30 · One more, to show range

Pick **one**, whichever behaves better on the day:

**Option A — an English caller**

| | |
|---|---|
| 👤 | Do you have the hoodie in large? |
| 🤖 | The cotton hoodie is 700 pounds, but large in grey is sold out. I have black and olive. |

**Option B — it knows when to stop**

| | Arabic | English subtitle |
|---|---|---|
| 👤 | عايز أعمل شكوى على طلب قديم | I want to complain about an old order |
| 🤖 | هحولك لحد من الفريق دلوقتي، استنى لحظة. | I'll put you through to the team, one moment. |

---

## 2:30 – 2:50 · How it is built, then stop

**On screen:** the architecture diagram from `README.md` (or a clean redraw), for
no more than eight seconds.

**Voice-over:**

> Twilio Conversation Relay does the speech — recognition, synthesis, turn-taking.
> My server only ever sees text: an LLM with six tools over the shop's SQLite
> database. Arabic is the hard part, and it is why every voice setting is pinned
> explicitly rather than left to a default.

**Final card (3 seconds):**

> Manzoma Voice · built for the Twilio Voice AI Hackathon
> `github.com/kareemkhaalil/manzoma-voice`

**Do not** end on "thanks for watching".

---

## Recording notes

- **Subtitles:** burn English subtitles into the video. The rules require an
  English translation of the demo video, and a judge watching with the sound off
  should still follow it. CapCut auto-caption on the Arabic audio is unreliable;
  type the lines from the table above.
- **Audio:** the agent's voice through a phone speaker recorded by a second device
  is acceptable. If it is muddy, hold phone B closer to phone A, not to your mouth.
- **No console output** on screen unless it is the dashboard. No `.env`, no keys,
  no terminal history.
- **Do not claim numbers you cannot show.** No merchant counts, no revenue
  figures, no "thousands of shops". The honest version — one shop's real data
  model, two shops running the POS it comes from — is a stronger story than an
  invented statistic, and it is the one a Twilio judge is equipped to check.
- **Upload to YouTube as Public**, not Unlisted. The rules say publicly visible.
