/**
 * Print the model IDs your key can actually use. Run this whenever a model name
 * in .env stops working — providers rename and retire models, and a stale name
 * looks exactly like a broken app.
 */
import { config } from '../src/config';
import { GeminiProvider } from '../src/agent/llm/gemini';
import { OpenAiCompatibleProvider } from '../src/agent/llm/openai-compatible';

const BASES: Record<string, string> = {
  groq: 'https://api.groq.com/openai/v1',
  openai: 'https://api.openai.com/v1',
  ollama: 'http://localhost:11434/v1',
};

async function main(): Promise<void> {
  const provider = config.llm.provider;
  if (provider === 'mock') {
    console.log('LLM_PROVIDER=mock — nothing to list. Set groq or gemini in .env.');
    return;
  }
  if (!config.llm.apiKey && provider !== 'ollama') {
    console.error('LLM_API_KEY is empty.');
    process.exit(1);
  }

  const models =
    provider === 'gemini'
      ? await new GeminiProvider({ apiKey: config.llm.apiKey, model: '' }).listModels()
      : await new OpenAiCompatibleProvider({
          name: provider,
          baseUrl: config.llm.baseUrl || BASES[provider],
          apiKey: config.llm.apiKey || 'ollama',
          model: '',
        }).listModels();

  console.log(`${models.length} models available for ${provider}:`);
  for (const m of models.sort()) console.log('  ' + m);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
