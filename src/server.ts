import http from 'node:http';
import { WebSocketServer } from 'ws';
import { createApp } from './app';
import { describeProvider } from './agent/llm';
import { assertVoiceConfigIsComplete, config, publicUrl, wsUrl } from './config';
import { isValidSignature } from './relay/signature';
import { RelaySession } from './relay/session';

const { app, db, llm } = createApp();

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  if (config.twilio.validateWs) {
    const sig = req.headers['x-twilio-signature'];
    const url = wsUrl();
    if (typeof sig !== 'string' || !isValidSignature(url, {}, sig, config.twilio.authToken)) {
      console.warn('[ws] rejected: bad X-Twilio-Signature');
      ws.close(1008, 'bad signature');
      return;
    }
  }

  const session = new RelaySession(ws, db, llm);
  ws.on('message', (data) => session.handleRaw(data.toString()));
  ws.on('close', () => session.close());
  ws.on('error', (err) => console.error('[ws] socket error:', err.message));
});

server.listen(config.port, () => {
  console.log(`\n  Manzoma Voice listening on http://localhost:${config.port}`);
  console.log(`  Playground    : http://localhost:${config.port}/playground   <- try the agent here`);
  console.log(`  TwiML webhook : ${config.publicHost ? publicUrl('/twiml') : '(set PUBLIC_HOST)'}`);
  console.log(`  WebSocket     : ${config.publicHost ? wsUrl() : '(set PUBLIC_HOST)'}`);
  console.log(`  Brain         : ${describeProvider()}`);
  console.log(`  Voice         : ${config.voice.lang} · STT ${config.voice.sttProvider}/${config.voice.sttModel} · TTS ${config.voice.ttsProvider}/${config.voice.ttsVoice}`);
  console.log(`  Dashboard     : http://localhost:${config.port}/dashboard\n`);

  for (const problem of assertVoiceConfigIsComplete()) console.warn(`  ! ${problem}`);
});
