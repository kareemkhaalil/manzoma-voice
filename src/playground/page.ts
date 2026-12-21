/**
 * The playground page, served at /playground.
 *
 * One self-contained document: no build step, no CDN, no framework. It exists
 * because an Arabic speaker cannot read Arabic transcripts in a Windows console,
 * and because a judge should be able to try the agent without dialling a phone.
 *
 * Kept as a string (not an .html file) so `tsc` and `tsx` both ship it without an
 * asset-copy step.
 */
export const PLAYGROUND_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>لوحة تجربة المساعد الصوتي · محل النور</title>
<style>
  :root {
    --ink: #1b1b1b;
    --muted: #6b6b6b;
    --line: #dcd8d1;
    --paper: #fbfaf7;
    --panel: #ffffff;
    --accent: #1f6f5c;
    --warn: #8a2b1f;
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    margin: 0;
    background: var(--paper);
    color: var(--ink);
    font-family: "Noto Naskh Arabic", "Noto Sans Arabic", "Segoe UI", "Geeza Pro", "Arabic Typesetting", Tahoma, system-ui, sans-serif;
    font-size: 17px;
    line-height: 1.9;
    display: flex;
    flex-direction: column;
  }
  header {
    border-bottom: 1px solid var(--line);
    padding: 14px 20px 12px;
    background: var(--panel);
  }
  header h1 { font-size: 19px; margin: 0; font-weight: 700; }
  header p { margin: 2px 0 0; color: var(--muted); font-size: 14px; line-height: 1.7; }
  #cfg { margin-top: 6px; font-size: 12px; color: var(--muted); direction: ltr; text-align: right; }
  main {
    flex: 1;
    overflow-y: auto;
    padding: 18px 20px 8px;
    max-width: 780px;
    width: 100%;
    margin: 0 auto;
  }
  .turn { margin-bottom: 18px; }
  .who { font-size: 12px; color: var(--muted); margin-bottom: 4px; }
  .bubble {
    padding: 10px 14px;
    border: 1px solid var(--line);
    background: var(--panel);
    border-radius: 4px;
    white-space: pre-wrap;
    word-wrap: break-word;
  }
  .turn.user .bubble {
    background: #f1f5f3;
    border-color: #cfe0d8;
    border-right: 3px solid var(--accent);
  }
  .turn.agent .bubble { border-left: 3px solid #c9c4bb; }
  .turn.error .bubble { border-color: #e0c4bf; color: var(--warn); background: #fbf1ef; }
  .trace {
    direction: ltr;
    text-align: left;
    margin-top: 6px;
    border-left: 2px solid var(--line);
    padding: 2px 0 2px 10px;
    font-size: 12.5px;
    line-height: 1.65;
    color: var(--muted);
  }
  .trace div { white-space: pre-wrap; word-break: break-word; }
  .trace .name { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; color: #2c5f52; font-weight: 600; }
  .trace .fail { color: var(--warn); }
  .trace .arrow { color: #9a948a; }
  .pending { color: var(--muted); font-style: normal; }
  footer {
    border-top: 1px solid var(--line);
    background: var(--panel);
    padding: 10px 20px 14px;
  }
  .inner { max-width: 780px; margin: 0 auto; }
  .suggest { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
  .suggest button {
    font: inherit;
    font-size: 13.5px;
    line-height: 1.5;
    padding: 4px 10px;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 3px;
    cursor: pointer;
  }
  .suggest button:hover { border-color: #b9b2a6; background: #f6f4f0; }
  form { display: flex; gap: 8px; align-items: flex-end; }
  textarea {
    flex: 1;
    font: inherit;
    font-size: 16px;
    line-height: 1.7;
    padding: 8px 10px;
    border: 1px solid #c9c4bb;
    border-radius: 3px;
    resize: none;
    min-height: 46px;
    max-height: 140px;
    background: var(--panel);
    color: var(--ink);
  }
  textarea:focus { outline: 2px solid #cfe0d8; outline-offset: 1px; border-color: var(--accent); }
  form button {
    font: inherit;
    font-size: 15px;
    padding: 10px 18px;
    background: var(--accent);
    color: #fff;
    border: 1px solid var(--accent);
    border-radius: 3px;
    cursor: pointer;
  }
  form button:disabled { opacity: .55; cursor: default; }
  .note { margin-top: 8px; font-size: 12.5px; color: var(--muted); line-height: 1.7; }
  .note a { color: var(--accent); }
  @media (max-width: 520px) {
    body { font-size: 16px; }
    main { padding: 14px 12px 6px; }
    header, footer { padding-left: 12px; padding-right: 12px; }
  }
</style>
</head>
<body>
<header>
  <div class="inner">
    <h1>محل النور · لوحة تجربة المساعد الصوتي</h1>
    <p>اكتب زي ما العميل بيتكلم في التليفون. الرد هنا هو نفس الرد اللي هيتقال في المكالمة، وكل رقم جاي من داتابيز المحل.</p>
    <div id="cfg"></div>
  </div>
</header>

<main id="log" aria-live="polite"></main>

<footer>
  <div class="inner">
    <div class="suggest" id="suggest"></div>
    <form id="f">
      <textarea id="q" rows="1" placeholder="اكتب رسالتك هنا…" autocomplete="off"></textarea>
      <button id="send" type="submit">ابعت</button>
    </form>
    <div class="note">
      نفس الـ agent اللي بيرد على التليفون: نفس الـ tools ونفس قاعدة البيانات. مفيش Twilio هنا، فمفيش دقايق بتتحسب.
      الأسطر الصغيرة تحت كل رد هي الـ tools اللي اشتغلت.
    </div>
  </div>
</footer>

<script>
(function () {
  var log = document.getElementById('log');
  var form = document.getElementById('f');
  var input = document.getElementById('q');
  var sendBtn = document.getElementById('send');
  var cfg = document.getElementById('cfg');
  var suggest = document.getElementById('suggest');
  var sessionId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random();
  var busy = false;

  var EXAMPLES = [
    'بكام التيشيرت القطن؟',
    'عندكوا بنطلون جينز مقاس 32 كحلي؟',
    'عايز أحجز تيشيرت قطن مقاس L أبيض',
    'المحل مفتوح دلوقتي؟',
    'عندي شكوى على طلب قديم'
  ];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function addTurn(role, text) {
    var turn = el('div', 'turn ' + role);
    turn.appendChild(el('div', 'who', role === 'user' ? 'العميل' : (role === 'error' ? 'خطأ' : 'المساعد')));
    var bubble = el('div', 'bubble', text);
    turn.appendChild(bubble);
    log.appendChild(turn);
    scrollToEnd();
    return turn;
  }

  function scrollToEnd() {
    // Two frames: the first lets the browser lay out the new bubble or trace
    // (including any wrapping), the second scrolls to the height that produced.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { log.scrollTop = log.scrollHeight; });
    });
  }

  function addTrace(turn, tools, handoff) {
    if (!tools || tools.length === 0) return;
    var box = el('div', 'trace');
    for (var i = 0; i < tools.length; i++) {
      var t = tools[i];
      var line = el('div');
      line.appendChild(el('span', 'name', t.name));
      line.appendChild(document.createTextNode('(' + JSON.stringify(t.args) + ')'));
      line.appendChild(el('span', 'arrow', '  →  '));
      line.appendChild(el('span', t.failed ? 'fail' : '', t.result));
      box.appendChild(line);
    }
    turn.appendChild(box);
    scrollToEnd();
  }

  function renderExamples() {
    for (var i = 0; i < EXAMPLES.length; i++) {
      (function (text) {
        var b = el('button', '', text);
        b.type = 'button';
        b.addEventListener('click', function () { send(text); });
        suggest.appendChild(b);
      })(EXAMPLES[i]);
    }
  }

  function send(text) {
    if (busy) return;
    var message = (text === undefined ? input.value : text).trim();
    if (!message) return;

    input.value = '';
    addTurn('user', message);
    var pending = addTurn('agent', '…');
    pending.querySelector('.bubble').className = 'bubble pending';

    busy = true;
    sendBtn.disabled = true;

    fetch('/api/playground/turn', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: sessionId, message: message })
    })
      .then(function (r) {
        return r.json().then(function (body) { return { ok: r.ok, body: body }; });
      })
      .then(function (res) {
        pending.remove();
        if (!res.ok) {
          addTurn('error', (res.body && res.body.error) || 'حصلت مشكلة في السيرفر.');
          return;
        }
        var reply = res.body.reply || '(مفيش رد)';
        if (res.body.handoff) reply += '  [تحويل لموظف: ' + res.body.handoff + ']';
        var turn = addTurn('agent', reply);
        addTrace(turn, res.body.tools, res.body.handoff);
      })
      .catch(function (err) {
        pending.remove();
        addTurn('error', 'مش قادر أوصل للسيرفر: ' + err.message);
      })
      .then(function () {
        busy = false;
        sendBtn.disabled = false;
        input.focus();
      });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    send();
  });

  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });

  renderExamples();

  fetch('/api/playground/info')
    .then(function (r) { return r.json(); })
    .then(function (info) {
      cfg.textContent = 'brain: ' + info.brain + '  ·  voice: ' + info.lang + ' via ' + info.stt + ' / ' + info.tts;
      if (info.greeting) addTurn('agent', info.greeting);
    })
    .catch(function () {
      addTurn('error', 'مش قادر أقرأ إعدادات السيرفر.');
    });
})();
</script>
</body>
</html>`;
