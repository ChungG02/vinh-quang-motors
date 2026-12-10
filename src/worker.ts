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
export { PluginBridge };
const emdashScheduled = createScheduledHandler();
export default {
  ...handler,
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
