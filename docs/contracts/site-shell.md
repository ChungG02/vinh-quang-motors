# Site shell contract

## Ownership

`layouts/Base.astro` owns document-level orchestration, global EmDash/Astro integration, global shell I/O, response-cache dependencies, and preparation of locale-aware shell data.

`site/shell/` owns site header/footer presentation and the local props contract shared by those shell components.

Current shell files include:

- `site/shell/SiteHeader.astro`;
- `site/shell/SiteFooter.astro`;
- `site/shell/LocalizedWidgetArea.astro`;
- `site/shell/shell-contract.ts`.

The contract belongs with the shell. Do not move it into `layouts/` merely because `Base.astro` supplies the props.

## Base responsibilities

`Base.astro` may own or prepare:

- document/head/body integration;
- global site identity loading;
- exact-locale `primary` and `footer` menu selection;
- footer widget-area loading and cache dependencies;
- locale-sensitive menu URL preparation;
- structural/content language-switcher links;
- SEO/document metadata passed by routes;
- current-path/document context;
- calls into the site shell.

It must not own client-specific header/footer art direction.

## Exact-locale public menus

EmDash may return a fallback menu for a requested locale. The public IntelCloud shell intentionally rejects that behavior for `primary` and `footer`.

`Base.astro` determines whether the requested locale has an exact menu row. If it does not, the shell receives no menu items for that menu and exposes a `missing` state for verification.

Do not present a Vietnamese fallback menu inside an English/Chinese public shell as if it were localized navigation.

Once a site is released as multilingual, delivery data should normally provide exact `primary` and `footer` rows for every enabled release locale.

## Menu URL policy

`Base.astro` localizes prepared internal menu URLs through `src/site/config/url-policy.ts` before passing them into presentation.

Prefer EmDash entity/reference menu items when the destination is a Page/Post/Taxonomy/Collection. `custom` menu items do not carry translation identity, so the Platform cannot safely substitute a different translated slug.

Shell components must not reconstruct content/taxonomy paths themselves.

## Language navigation

The shell receives presentation-ready locale links.

Structural routes may generate locale links from shared route identity. Content-detail routes use real published translation siblings returned by EmDash.

Header and Footer may render the same language-navigation capability. They do not query translations independently.

A language switcher is navigation UI; canonical/hreflang SEO metadata remains owned by the document/EmDash head integration.

## Footer widget-area policy

The upstream footer widget area is site-wide rather than a translation group. The strict multilingual shell therefore uses an explicit preparation policy in `Base.astro`.

Current behavior:

- content widgets render only in the default locale;
- menu widgets render only when the referenced menu exists as an exact row for the request locale;
- a `footer` menu widget is omitted because Footer Navigation already owns that menu;
- component widgets are omitted from the strict multilingual footer until their component ID has a locale-aware rendering contract.

`LocalizedWidgetArea.astro` renders the prepared widget data only. It must not add query/fallback ownership.

Do not generalize this policy to every future widget surface without checking the upstream widget type and real use case.

## Footer identity and site settings

Brand title/logo may be shared site-wide.

Do not use the global Site Settings tagline as localized footer marketing copy when the site requires per-locale wording; Site Settings are not the translation owner for that copy in the current architecture.

If a client needs localized footer prose, put it in a translation-capable CMS/site-specific owner rather than adding runtime automatic translation.

## Shell responsibilities

Header/footer may:

- render site navigation and identity;
- render prepared language navigation;
- render prepared localized widget data;
- use site URL policy through prepared props;
- compose reusable semantic components/structure primitives.

Header/footer must not:

- import `queries/`;
- import back into `layouts/` or `pages/`;
- add custom EmDash query ownership;
- implement locale fallback policy independently;
- duplicate content/taxonomy URL rules that belong to site URL policy.

## Verification

When shell/menu/widget locale behavior changes, run the shell runtime verifier against a running target:

```powershell
node scripts/verify-shell-locale.mjs
```

The verifier checks the rendered shell state and crawls internal Header/Footer links for HTTP failures.

On a Staging/release dataset where every enabled locale is expected to have exact `primary` and `footer` menu rows, require them explicitly:

```powershell
node scripts/verify-shell-locale.mjs `
  --base-url <staging-url> `
  --require-menus
```

A missing exact menu is not automatically a source-code defect while translation data is still being prepared. Treat it as a delivery-data failure once the release contract requires that locale/menu.

## Reference implementation

The current header/footer markup, column layout, search placement, menu presentation, language-switcher placement, widget layout, copy, and visual styling are reference-site implementation details.

They are not required client patterns. Client delivery may rewrite the shell while maintaining the data/import/locale boundary.
