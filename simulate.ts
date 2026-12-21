/**
 * Talk to the agent with your keyboard instead of your phone.
 *
 *   npm run simulate                    interactive
 *   npm run simulate -- --script        fixed conversation, for tests/CI
 *   npm run simulate -- --text "بكام التيشيرت"
 *
 * This exercises the real AgentCore: same prompt, same tools, same database, same
 * order writing. Only the audio and the Twilio transport are missing, which is
 * exactly the part that costs money.
 */
import readline from 'node:readline';
import { AgentCore } from '../src/agent/agent';
import { createProvider, describeProvider } from '../src/agent/llm';
import { config } from '../src/config';
import { getDb } from '../src/data/context';

const SCRIPTED_TURNS = [
  'السلام عليكم',
  'بكام التيشيرت القطن؟',
  'عندكوا بنطلون جينز مقاس 32 كحلي؟',
  'طيب عايز أحجز تيشيرت قطن مقاس L أبيض',
  'استلام من المحل، اسمي كريم وتليفوني 01000000000',
  'المحل مفتوح دلوقتي؟',
  'شكراً، سلام',
];

async function runTurn(agent: AgentCore, text: string): Promise<void> {
  const started = Date.now();
  let firstTokenAt = 0;
  let spoken = '';

  process.stdout.write('\n👤 ' + text + '\n');

  let printedReplyHeader = false;
  const startReply = () => {
    if (printedReplyHeader) return;
    printedReplyHeader = true;
    process.stdout.write('🤖 ');
  };

  const outcome = await agent.handleTurn(text, {
    onToken: (token) => {
      if (!firstTokenAt) firstTokenAt = Date.now();
      spoken += token;
      startReply();
      process.stdout.write(token);
    },
    onToolCall: (name, args, result) => {
      const json = JSON.stringify(result);
      process.stdout.write(`   ⚙️  ${name}(${JSON.stringify(args)}) → ${json.slice(0, 150)}${json.length > 150 ? '…' : ''}\n`);
    },
    onHandoff: (reason) => process.stdout.write(`   ☎️  handoff → ${reason}\n`),
  });

  const total = Date.now() - started;
  const ttft = firstTokenAt ? firstTokenAt - started : 0;
  process.stdout.write(`\n   ⏱  first token ${ttft}ms · total ${total}ms · tools: ${outcome.toolCalls.map((t) => t.name).join(', ') || 'none'}\n`);
  if (outcome.handoff) process.stdout.write('   (call would end with handoffData here)\n');
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const textFlag = argv.indexOf('--text');
  const scripted = argv.includes('--script');
  const oneShot = textFlag !== -1 ? argv[textFlag + 1] : undefined;

  const db = getDb();
  const llm = createProvider();

  console.log(`\n  Manzoma Voice — text simulator`);
  console.log(`  brain: ${describeProvider()}`);
  console.log(`  db:    ${config.dbPath}`);
  console.log(`  (no Twilio, no audio: everything else is the real thing)\n`);

  if (oneShot) {
    const agent = new AgentCore(llm, db, 'sim-one-shot');
    agent.seedGreeting(config.welcomeGreeting);
    await runTurn(agent, oneShot);
    return;
  }

  if (scripted) {
    const agent = new AgentCore(llm, db, 'sim-scripted');
    agent.seedGreeting(config.welcomeGreeting);
    for (const turn of SCRIPTED_TURNS) await runTurn(agent, turn);
    console.log('');
    return;
  }

  const agent = new AgentCore(llm, db, 'sim-interactive');
  agent.seedGreeting(config.welcomeGreeting);
  console.log(`🤖 ${config.welcomeGreeting}\n`);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (): void => {
    rl.question('👤 ', async (answer) => {
      if (['خروج', 'exit', 'quit'].includes(answer.trim())) {
        rl.close();
        return;
      }
      await runTurn(agent, answer);
      ask();
    });
  };
  ask();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
