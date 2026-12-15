// Provider error text can echo input or credentials. Keep only known codes.
const REASONS = new Set([
  "API_KEY_INVALID",
  "API_KEY_EXPIRED",
  "API_KEY_SERVICE_BLOCKED",
  "API_KEY_HTTP_REFERRER_BLOCKED",
  "API_KEY_IP_ADDRESS_BLOCKED",
  "SERVICE_DISABLED",
  "BILLING_DISABLED",
  "CONSUMER_INVALID",
  "RATE_LIMIT_EXCEEDED",
  "RESOURCE_EXHAUSTED",
  "INVALID_ARGUMENT",
  "FAILED_PRECONDITION",
  "PERMISSION_DENIED",
  "UNAUTHENTICATED",
]);

export async function providerErrorReason(
  response: Response,
): Promise<string | null> {
  try {
    const data = (await response.json()) as {
      error?: {
        details?: { reason?: unknown }[];
        status?: unknown;
        message?: unknown;
      };
    };
    const details = data.error?.details;
    for (const detail of Array.isArray(details) ? details : []) {
      if (typeof detail?.reason === "string" && REASONS.has(detail.reason))
        return detail.reason;
    }
    // Some Gemini failures omit ErrorInfo. Classify known messages without
    // retaining provider text, which may contain the submitted document.
    const message = data.error?.message;
    if (typeof message === "string") {
      if (/user location is not supported/i.test(message))
        return "LOCATION_NOT_SUPPORTED";
      if (/API key not valid|API key expired/i.test(message))
        return "API_KEY_INVALID";
    }
    const status = data.error?.status;
    if (typeof status === "string" && REASONS.has(status)) return status;
  } catch {
    /* Non-JSON upstream errors still retain the HTTP status. */
  }
  return null;
}
