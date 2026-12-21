/**
 * Model IDs get retired. Groq shut down llama-3.3-70b-versatile and
 * llama-3.1-8b-instant on 16 Aug 2026, and a fresh install then fails with a
 * 404 model_not_found that reads like a bad API key.
 *
 * So the configured model is never trusted blindly: when the provider says the
 * model does not exist, the app asks the provider what it does have, picks a
 * replacement from a preference list, says so out loud, and retries once.
 *
 * The selection itself is a pure function so it can be tested against a stubbed
 * model list without touching the network.
 */

export interface ModelPick {
  model: string;
  /** True when the configured model was not available and this is a substitute. */
  changed: boolean;
  /** The model that was configured but missing, when there was one. */
  missing?: string;
}

export function pickModel(opts: {
  configured?: string;
  available: string[];
  preferred?: string[];
}): ModelPick | undefined {
  const available = opts.available.filter((m) => typeof m === 'string' && m.length > 0);
  if (available.length === 0) return undefined;

  const configured = opts.configured?.trim();
  if (configured && available.includes(configured)) {
    return { model: configured, changed: false };
  }

  for (const candidate of opts.preferred ?? []) {
    if (available.includes(candidate)) {
      return { model: candidate, changed: true, missing: configured };
    }
  }

  return { model: available[0], changed: true, missing: configured };
}

/**
 * Does this response mean "that model is gone" rather than "your key is wrong"?
 * Providers differ in wording, so match on the shape rather than one exact body.
 */
export function looksLikeMissingModel(status: number, body: string): boolean {
  if (status !== 404 && status !== 400) return false;
  const b = body.toLowerCase();
  const mentionsModel = b.includes('model');
  if (!mentionsModel) return false;
  return (
    b.includes('model_not_found') ||
    b.includes('does not exist') ||
    b.includes('not found') ||
    b.includes('decommission') ||
    b.includes('deprecat') ||
    b.includes('no longer supported') ||
    b.includes('unknown model')
  );
}

/** A short, readable list for an error message. */
export function summariseModels(available: string[], limit = 12): string {
  const shown = available.slice(0, limit);
  const more = available.length - shown.length;
  return shown.join(', ') + (more > 0 ? `, and ${more} more` : '');
}
