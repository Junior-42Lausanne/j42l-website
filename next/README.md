# Junior 42 Lausanne Official Website

## Next.js module

<br>

### Environment variables
<details>
<summary>click to expand</summary>
<pre>
COMPOSE_BAKE=
STRAPI_API_TOKEN=
STRAPI_REVALIDATE_SECONDS=3600
STRAPI_API_URL=http://localhost:1337
NEXT_PUBLIC_STRAPI_URL=http://localhost:1337
NEXT_PUBLIC_SITE_URL=https://j42l.ch
STRAPI_URL=</pre>
</details>

Set these values in `next/.env` when running Next.js directly on your machine.
`STRAPI_API_URL` is used by server-side requests (and optional `STRAPI_API_TOKEN` adds a `Bearer` header). If unset, `STRAPI_API_URL` falls back to `NEXT_PUBLIC_STRAPI_URL`, then `http://localhost:1337`.

The local development and staging Compose files override `STRAPI_API_URL` with
`http://strapi-app:1337` so Next.js can reach Strapi on the Docker network.
Dokploy staging and production use the same runtime default (`http://strapi-app:1337`), with an optional `STRAPI_API_URL` override in the root `.env` / Dokploy environment settings.
Keep `NEXT_PUBLIC_STRAPI_URL` accessible from the browser: use
`http://localhost:1337` locally, `https://admin.staging.j42l.ch` for staging,
and `https://admin.j42l.ch` for production.

### Static generation & ISR caching
Pages under `/[lang]` and `/[lang]/[...slug]` use Incremental Static Regeneration (ISR) every `STRAPI_REVALIDATE_SECONDS` seconds (default: `3600`), with `dynamicParams = true` so newly published Strapi pages render on their first request without requiring a Docker rebuild.
- `generateStaticParams` prerenders pages at build time only when Strapi is reachable during `next build`.
- On Dokploy, `STRAPI_API_URL=http://strapi-app:1337` is used at runtime and `strapi-app` is not running during `docker build`: `generateStaticParams` logs a warning, returns `[]`, and pages are generated via ISR on first request. `STRAPI_API_TOKEN` is provided at runtime via `.env` and is not passed as a build argument.

<br>

### Utilisation
In local, you can access the prototype at [localhost:3001](http://localhost:3001). When deployed, staging can be accesed at [staging.j42l.ch](staging.j42l.ch) and production at [j42l.ch](j42l.ch).

<br>

### How does this work?
The general flow is as below:
1. User requests home page (work the same for all page).
2. [Middleware](./src/middleware.ts) prompts for login if it is staging, otherwise next.
3. [Global elements](./src/app/layout.tsx) ([Navigation bar](./src/sections/NavBar.tsx), navigation menu (inside navigation bar using `getStrapiNavBarMenuData`), [footer](./src/sections/Footer.tsx) and contact information (inside footer using `getStrapiContactDetailsData()`)) are fetched with `getStrapiGlobalData()` to render navigation bar and footer. Navigation menu is rendered in a loop using `menuRenderer()`.
4. The [Home](./src/app/page.tsx) page content is fetched by passing a path and a custom query to `getStrapiData()`. Meta data is also fetched by passing a path to `getStrapiMetadata()`. The path can be retrieve by going to Strapi admin panel -> Setting -> Roles -> Public.
5. Meta data will be rendered automatically. Page content (which is correspond to Strapi dynamic content block) is an array of sections and will be rendered in a loop using `blockRenderer()`.

<br>

### SEO: sitemap.xml and robots.txt
- `sitemap.xml` is generated dynamically from [sitemap.ts](./src/app/sitemap.ts) by querying Strapi (`/api/accueil` and `/api/pages`, including `/legals/*`) across `en`, `fr`, and `de` with `xhtml:link` `hreflang` alternates and `updatedAt` timestamps (canonical domain via `NEXT_PUBLIC_SITE_URL`, defaulting to `https://j42l.ch`). If Strapi is unreachable during a cold build, it falls back to localized Home entries and revalidates via ISR.
- `robots.txt` is generated from [robots.ts](./src/app/robots.ts), allowing `/` (including `/legals/*`) on production and disallowing `/` (with an empty `sitemap.xml`) when `STAGING=true`.
