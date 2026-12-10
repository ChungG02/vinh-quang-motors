import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";
import react from "@astrojs/react";
import { d1, r2, sandbox } from "@emdash-cms/cloudflare";
import { defineConfig, fontProviders } from "astro/config";
import emdash from "emdash/astro";

const siteI18n = {
  defaultLocale: "vi",
  locales: ["vi"],
};

const localizedPublicRouteRegistry = [
  { pattern: "", entrypoint: "./src/pages/index.astro" },
  { pattern: "posts", entrypoint: "./src/pages/posts/index.astro" },
  { pattern: "posts/[slug]", entrypoint: "./src/pages/posts/[slug].astro" },
  { pattern: "pages/[slug]", entrypoint: "./src/pages/pages/[slug].astro" },
  {
    pattern: "category/[slug]",
    entrypoint: "./src/pages/category/[slug].astro",
  },
  { pattern: "tag/[slug]", entrypoint: "./src/pages/tag/[slug].astro" },
  { pattern: "search", entrypoint: "./src/pages/search.astro" },
  { pattern: "rss.xml", entrypoint: "./src/pages/rss.xml.ts" },
];

function localizedPublicRoutes({ defaultLocale, locales }) {
  return {
    name: "intelcloud-localized-public-routes",

    hooks: {
      "astro:config:setup": ({ injectRoute, logger }) => {
        if (!locales.every((locale) => typeof locale === "string")) {
          throw new Error(
            "IntelCloud localized public routes currently require string locale codes.",
          );
        }

        const localizedLocales = locales.filter(
          (locale) => locale !== defaultLocale,
        );

        for (const locale of localizedLocales) {
          for (const route of localizedPublicRouteRegistry) {
            const pattern = route.pattern
              ? `/${locale}/${route.pattern}`
              : `/${locale}`;
            injectRoute({
              pattern,
              entrypoint: new URL(route.entrypoint, import.meta.url),
              prerender: false,
            });
          }

          logger.info(
            `Injected ${localizedPublicRouteRegistry.length} public routes for "${locale}"`,
          );
        }
      },
    },
  };
}

export default defineConfig({
  output: "server",
  adapter: cloudflare(),
  // EmDash 1.6 applies its native media cache and purge tags when this provider exists.
  // Do not add broad routeRules: src/middleware.ts keeps other SSR routes uncached.
  cache: { provider: cacheCloudflare() },
  i18n: siteI18n,
  image: {
    layout: "constrained",
    responsiveStyles: true,
  },
  integrations: [
    react(),
    localizedPublicRoutes(siteI18n),
    emdash({
      database: d1({ binding: "DB", session: "auto" }),
      storage: r2({ binding: "MEDIA" }),
      sandboxRunner: sandbox(),
      marketplace: "https://marketplace.emdashcms.com",
    }),
  ],
  fonts: [
    {
      provider: fontProviders.google(),
      name: "Be Vietnam Pro",
      cssVariable: "--font-be-vietnam-pro",
      weights: [400, 500, 600, 700, 800, 900],
      styles: ["normal"],
      subsets: ["latin", "vietnamese"],
      fallbacks: ["Arial", "sans-serif"],
    },
    {
      provider: fontProviders.google(),
      name: "Noto Serif",
      cssVariable: "--font-noto-serif",
      weights: [400, 600, 700],
      styles: ["normal"],
      subsets: ["latin", "vietnamese"],
      fallbacks: ["Georgia", "serif"],
    },
    {
      provider: fontProviders.google(),
      name: "JetBrains Mono",
      cssVariable: "--font-jetbrains-mono",
      weights: [400, 500, 600, 700],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["monospace"],
    },
  ],
  devToolbar: { enabled: false },
});
