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
export default {
  ...handler,
  fetch(request, env, context) {
    const siteUrl = (env as { EMDASH_SITE_URL?: string }).EMDASH_SITE_URL;
    return routeWordPressRequest(
      request,
      (forwarded) => handler.fetch(forwarded, env, context),
      siteUrl,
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
