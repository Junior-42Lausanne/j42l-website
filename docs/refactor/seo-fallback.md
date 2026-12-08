# Dynamic Localized SEO Fallback (`title.template` + Strapi `Global`)

**Branch:** `refactor/seo-fallback` (stacked on `refactor/dynamic-routing`)  
**Scope:** Issue 4 — Replace hardcoded per-locale SEO fallback branches across Next.js pages with Next.js Metadata `title.template` in `app/[lang]/layout.tsx` and localized default SEO fields in Strapi's `Global` Single Type.

---

## 1. Overview & Motivation

Previously, SEO metadata management had three maintenance pain points:

1. **Duplicated per-locale `if/else` fallback blocks**: Page `generateMetadata` functions hardcoded `if (locale === "de") ... else if (locale === "fr") ... else ...` fallback titles and `"Junior 42 Lausanne"` descriptions in code rather than letting editors manage site-wide defaults in Strapi.
2. **Manual `- J42L` brand suffixing**: Titles manually appended `- J42L` in both Strapi entries and Next.js fallback helpers (`withBrandSuffix(humanizeSlug(...))`), risking either missing suffixes or duplicated `Page - J42L - J42L` titles when migrating to a layout template.
3. **Uncached metadata fetches (`cache: "no-store"`)**: `getStrapiMetadata` and `getStrapiPageMetadata` forced `{ cache: "no-store" }`, bypassing Next.js fetch deduplication and static/ISR caching.

### Target Architecture

```mermaid
flowchart LR
    subgraph Strapi["Strapi v5 (./strapi)"]
        Global["Single Type: global\n(defaultMetaTitle, defaultMetaDescription)"]
        Accueil["Single Type: accueil\n(optional metaTitle, metaDescription)"]
        Pages["Collection Type: page\n(title + optional metaTitle, metaDescription)"]
    end

    subgraph NextApp["Next.js 15 App Router (./next)"]
        Layout["app/[lang]/layout.tsx\ngenerateMetadata\ntitle: { template: '%s - J42L', default }"]
        Home["app/[lang]/page.tsx\ngenerateMetadata (normalized)"]
        Subpage["app/[lang]/[...slug]/page.tsx\ngenerateMetadata (normalized)"]
        Fallback["utils/seo.ts\nLAST_RESORT_SEO + normalizePageTitle"]
    end

    Global --> Layout
    Fallback --> Layout
    Accueil --> Home
    Pages --> Subpage
    Fallback --> Home
    Fallback --> Subpage
```

---

## 2. Key Architectural Decisions

1. **Localized SEO defaults in Strapi `Global`**:
   - Extended `strapi/src/api/global/content-types/global/schema.json` with optional, localized `defaultMetaTitle` (`string`) and `defaultMetaDescription` (`text`).
   - Kept a minimal `LAST_RESORT_SEO` map in `next/src/utils/seo.ts` strictly for cold builds when Strapi is offline or before editors populate `Global` SEO fields.
2. **Next.js Metadata `title.template` in `app/[lang]/layout.tsx`**:
   - `app/[lang]/layout.tsx` exports `generateMetadata` returning `metadataBase: new URL(getSiteUrl())`, `title: { template: "%s - J42L", default: defaultTitle }`, and `description: defaultDescription`.
   - Because `getStrapiGlobalData(locale)` does not specify `{ cache: "no-store" }` or a restrictive top-level `fields` filter, Strapi v5 returns `defaultMetaTitle` and `defaultMetaDescription` alongside `global`, and Next.js deduplicates the `fetch` call shared between `generateMetadata` and `LocaleLayout` in the same render pass.
3. **Idempotent title suffix normalization (`normalizePageTitle`)**:
   - `normalizePageTitle` strips any trailing `- J42L` or `| J42L` suffix (`/(?:\s*[-|]\s*J42L)+$/i`) from page-level `metaTitle` (or `page.title`) values so both `"Web"` and legacy `"Web - J42L"` Strapi entries render `<title>Web - J42L</title>` without double suffixes.
4. **Clean inheritance when page SEO fields are omitted**:
   - Both `accueil` and `page` schemas mark `metaTitle` and `metaDescription` as `"required": false` without `"unique": true`.
   - `app/[lang]/page.tsx` and `app/[lang]/[...slug]/page.tsx` conditionally include `title` and `description` keys only when non-empty, allowing Next.js to inherit `layout.tsx`'s localized `title.default` and `description` automatically.

---

## 3. Summary of Changes

### 3.1 Strapi Backend (`./strapi`)

* **`strapi/src/api/global/content-types/global/schema.json`**:
  - Added localized, optional `defaultMetaTitle` (`string`) and `defaultMetaDescription` (`text`) attributes.
* **`strapi/types/generated/contentTypes.d.ts`**:
  - Added `defaultMetaDescription` and `defaultMetaTitle` attribute definitions to `ApiGlobalGlobal`.
* **`strapi/src/api/accueil/content-types/accueil/schema.json` & `strapi/src/api/page/content-types/page/schema.json`**:
  - Verified `metaTitle` and `metaDescription` remain optional (`required: false`) and non-unique.

### 3.2 Next.js Utilities & Metadata Fetchers (`./next/src/utils`)

* **`next/src/utils/seo.ts`**:
  - Added `LAST_RESORT_SEO` per-locale fallback map and `normalizePageTitle(rawTitle)` helper.
* **`next/src/utils/utils.tsx`** & **`.env.example`**:
  - Added `getSiteUrl()` resolving `NEXT_PUBLIC_SITE_URL` / `SITE_URL` (defaulting to `https://j42l.ch`, stripping trailing slashes, and guarding invalid URL strings).
  - Documented `NEXT_PUBLIC_SITE_URL=https://j42l.ch` in `.env.example`.
* **`next/src/utils/fetchStrapiData.tsx`**:
  - Removed obsolete `humanizeSlug` and `withBrandSuffix` helpers.
  - Updated `getStrapiMetadata(path, locale)` to drop fallback parameters and `{ cache: "no-store" }`, normalize `metaTitle` via `normalizePageTitle`, and return `{ title: undefined, description: undefined }` on error.
  - Updated `getStrapiPageMetadata(segments, locale)` to drop `{ cache: "no-store" }` and hardcoded fallback strings, resolving `normalizePageTitle(entry?.metaTitle) ?? normalizePageTitle(entry?.title)` and `entry?.metaDescription?.trim() || undefined`.

### 3.3 Next.js App Router Layouts & Pages (`./next/src/app/[lang]`)

* **`next/src/app/[lang]/layout.tsx`**:
  - Exported `generateMetadata` providing `metadataBase`, `title: { template: "%s - J42L", default: defaultTitle }`, and `description: defaultDescription` from Strapi `Global` (with `LAST_RESORT_SEO` fallback).
* **`next/src/app/[lang]/page.tsx` & `next/src/app/[lang]/[...slug]/page.tsx`**:
  - Removed hardcoded per-locale `if/else` fallback strings and conditionally returned `title` and `description` only when present.

---

## 4. Verification Performed

1. **Hardcoded SEO Audit**:
   - Confirmed `grep -rn 'Junior 42 Lausanne' next/src/app/` returns **0 matches** and no per-locale SEO `if/else` blocks remain in page files.
2. **Unit & Integration Assertions**:
   - Verified `normalizePageTitle` across `"Web - J42L"`, `"Web | J42L"`, `"Web"`, `"About J42L - J42L"`, `"J42L - J42L"`, `" - J42L"`, `""`, `null`, and `undefined`.
   - Verified `getSiteUrl`, `getStrapiMetadata`, `getStrapiPageMetadata`, and `generateMetadata` in `[lang]/layout.tsx`, `[lang]/page.tsx`, and `[lang]/[...slug]/page.tsx` across populated, blank, and offline Strapi responses.
3. **Typecheck, Lint & Production Build**:
   - `tsc --noEmit` in `./strapi` passed with zero errors.
   - `tsc --noEmit`, `npm run lint`, and `npm run build` in `./next` passed with zero errors or warnings.

---

## 5. Post-Deployment Checklist (Strapi Admin)

1. Open **Content Manager -> Single Types -> Data - Global** in Strapi Admin.
2. For each locale (`en`, `fr`, `de`), populate **`defaultMetaTitle`** (e.g. `Junior 42 Lausanne - J42L`) and **`defaultMetaDescription`**, then click **Publish**.
3. Ensure `NEXT_PUBLIC_SITE_URL` is set in staging/production environments (e.g. `https://j42l.ch` in production, `https://staging.j42l.ch` in staging).
