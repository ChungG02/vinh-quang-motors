import handler, {
  createScheduledHandler,
  PluginBridge,
} from "@emdash-cms/cloudflare/worker";
import {
  runScheduledChatbotSync,
  originOf,
  publicSourcePath,
  purgeHistory,
  type VQChatbotEnv,
} from "@queries/chatbot";
import { routeWordPressRequest } from "@site/config/wordpress-routing";
export { PluginBridge };
const emdashScheduled = createScheduledHandler();

/** Allow browser geolocation only for public HTML when Smart Rescue is enabled.
 * Preserve other policy directives and never grant geolocation to third-party frames.
 * The browser still requires the customer's permission.
 */
function withRescueGeolocation(
  request: Request,
  response: Response,
  enabled: boolean,
): Response {
  if (
    !enabled ||
    !["GET", "HEAD"].includes(request.method) ||
    response.status !== 200 ||
    !/^text\/html(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")
  )
    return response;
  const path = new URL(request.url).pathname;
  if (
    /^\/(?:_|\.|api(?:\/|$)|admin(?:\/|$)|wp-admin(?:\/|$)|wp-login\.php(?:\/|$)|cdn-cgi(?:\/|$))/i.test(
      path,
    )
  )
    return response;

  const headers = new Headers(response.headers);
  const policy = (headers.get("Permissions-Policy") ?? "")
    .split(",")
    .map((directive) => directive.trim())
    .filter((directive) => directive && !/^geolocation\s*=/i.test(directive));
  policy.push("geolocation=(self)");
  headers.set("Permissions-Policy", policy.join(", "));
  // Older clients may also recognize Feature-Policy. Only adjust its GPS directive.
  const legacy = headers.get("Feature-Policy");
  if (legacy !== null) {
    const directives = legacy
      .split(";")
      .map((directive) => directive.trim())
      .filter(
        (directive) => directive && !/^geolocation(?:\s|$)/i.test(directive),
      );
    directives.push("geolocation 'self'");
    headers.set("Feature-Policy", directives.join("; "));
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  ...handler,
  async fetch(request, env, context) {
    const config = env as {
      EMDASH_SITE_URL?: string;
      VQ_RESCUE_ENABLED?: string;
    };
    const response = await routeWordPressRequest(
      request,
      (forwarded) => handler.fetch(forwarded, env, context),
      config.EMDASH_SITE_URL,
    );
    return withRescueGeolocation(
      request,
      response,
      config.VQ_RESCUE_ENABLED === "true",
    );
  },
  scheduled(controller, env, context) {
    emdashScheduled(controller, env, context);
    const e = env as unknown as VQChatbotEnv;
    if (e.CHATBOT_SYNC_ENABLED === "true")
      context.waitUntil(
        runScheduledChatbotSync(e, {
          origin: originOf(e),
          sourcePath: (_locale, collection, slug) =>
            publicSourcePath(collection, slug),
        }).catch(() => console.warn("[VQ chatbot] cron deferred")),
      );
    if (e.CHATBOT_SAVE_HISTORY === "true" || e.CHATBOT_SYNC_ENABLED === "true")
      context.waitUntil(
        purgeHistory(e).catch(() =>
          console.warn("[VQ chatbot] retention deferred"),
        ),
      );
  },
} satisfies ExportedHandler;
