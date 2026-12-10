/**
 * Vinh Quang — authentication for internal chatbot administration APIs.
 * Server-side only. Never import this module from browser code.
 */

const MIN_TOKEN_LENGTH = 32;
const MAX_AUTHORIZATION_LENGTH = 512;
const encoder = new TextEncoder();

/**
 * Compare all bytes without exiting at the first
 * unequal character.
 */
function constantTimeEqual(candidate: string, expected: string): boolean {
  const a = encoder.encode(candidate);
  const b = encoder.encode(expected);

  let difference = a.length ^ b.length;

  for (let i = 0; i < b.length; i++) {
    difference |= (a[i] ?? 0) ^ b[i];
  }

  return difference === 0;
}

/**
 * Accept only:
 * Authorization: Bearer <token>
 *
 * Tokens in URLs, cookies or request bodies
 * are not accepted.
 */
export function validSyncToken(
  request: Request,
  configuredToken: string | undefined,
): boolean {
  if (
    !configuredToken ||
    encoder.encode(configuredToken).length < MIN_TOKEN_LENGTH
  ) {
    return false;
  }

  const header = request.headers.get("authorization");

  if (!header || header.length > MAX_AUTHORIZATION_LENGTH) {
    return false;
  }

  const match = /^Bearer ([^\s,]+)$/i.exec(header);

  if (!match) {
    return false;
  }

  return constantTimeEqual(match[1], configuredToken);
}

/**
 * Authentication middleware helper.
 *
 * Returns:
 * - null: authorized
 * - Response: unauthorized or misconfigured
 *
 * Call at the beginning of internal API handlers.
 */
export function requireSyncAuth(
  request: Request,
  configuredToken: string | undefined,
): Response | null {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });

  if (
    !configuredToken ||
    encoder.encode(configuredToken).length < MIN_TOKEN_LENGTH
  ) {
    return new Response(
      JSON.stringify({
        error: "Chatbot sync is not configured",
      }),
      {
        status: 503,
        headers,
      },
    );
  }

  if (!validSyncToken(request, configuredToken)) {
    headers.set(
      "www-authenticate",
      'Bearer realm="vinhquang-chatbot-internal"',
    );

    return new Response(
      JSON.stringify({
        error: "Unauthorized",
      }),
      {
        status: 401,
        headers,
      },
    );
  }

  return null;
}
