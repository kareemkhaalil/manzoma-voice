import crypto from 'node:crypto';

/**
 * Twilio request signature (the same scheme for webhooks and for the WebSocket
 * upgrade): base64(HMAC-SHA1(authToken, url + sortedFormParams)).
 *
 * Off by default while you bring up your first call — a tunnel URL that does not
 * exactly match what Twilio signed will reject every request, and that is a
 * miserable thing to debug at 2am. Turn it on before you submit; see README.
 */
export function expectedSignature(url: string, params: Record<string, string>, authToken: string): string {
  const sorted = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], '');
  return crypto.createHmac('sha1', authToken).update(url + sorted).digest('base64');
}

export function isValidSignature(
  url: string,
  params: Record<string, string>,
  signature: string | undefined,
  authToken: string
): boolean {
  if (!signature || !authToken) return false;
  const expected = expectedSignature(url, params, authToken);
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
