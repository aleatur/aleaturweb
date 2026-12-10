# Catalog experience

## Routes and state

The home page leads with one product and a category index. Up to five other products can appear below the index. The opening product appears only once, and the highlights section is omitted when there are no other eligible products. Purchase guidance and contact close the page. The complete inventory lives at `/catalogo`.

The visual system uses restrained dark neutrals, sans-serif headings, natural line breaks and subtle warm accents. The serif is reserved for the brand wordmark. Selection uses compact product rows, an unboxed empty state and one primary consultation action. Routine storage/account/reservation explanations belong in technical documentation; storage failures still receive contextual feedback. Image source improvements are covered in [the image plan](image-optimization-plan.md).

Catalog pages show up to 24 products in the two- and four-column layouts (up to 1312 px) and 25 in the five-column layout. URL parameters are `q`, `categoria`, `marca`, `orden` and `pagina`. Search is submitted with Enter or Buscar, so typing does not create history entries or repeatedly announce result counts. Search handles accents, reversed word order, compact names such as `9pm`, catalog IDs and published olfactory references. Under relevance sorting, direct name, brand and ID matches precede reference matches. A reference match shows the reference from Sheets on its card. Brand/name is the explicit default without a search. Invalid filters are discarded and stale page numbers are clamped. Changing filters resets page 1.

Product routes use `/producto/ALE-####`. On mobile, the brand and full name precede the documentary photo, followed by the WhatsApp consultation and secondary actions. The image can be enlarged to the available source detail. The `desde` parameter accepts only internal catalog or selection destinations. Catalog card navigation records the position and focused product in session storage, allowing the return link to restore the same result batch and position. Native history supports back/forward navigation.

`/seleccion` stores catalog IDs under `aleatur.selection.v1` and synchronizes changes between tabs when local storage works. If a write fails, the open tab keeps the list in memory across internal navigation and records its IDs in browser history when possible. If the browser also blocks history updates, the selection can be consulted on the current page. Removing a product offers Undo and restores focus when the notice is dismissed. Unknown IDs are identified as outside the current catalog and can be removed. WhatsApp links split long selections into groups below 1,800 URL characters.

## Editorial source

The `Catálogo` sheet is the single editable master. Storefront grouping uses `CATEGORIA_TIENDA`; the optional `NOMBRE_WEB` preserves a public name override. The homepage fills from stock, editorial `PORTADA`, then the eligible published snapshot; it does not use manual priority. Product imagery preserves each existing AVIF/WebP pair by ID.

The 16-column master export is accepted directly; fields are located by header. Publication and homepage roles are adjacent in columns L/M:

`ID,MARCA,PRODUCTO,CATEGORIA_WEB,ML,PÚBLICO,FAMILIA,REFERENCIA,NOTAS,CODIGO_MARCA,CONCENTRACION,PUBLICAR,PORTADA,IMAGEN,CATEGORIA_TIENDA,NOMBRE_WEB`

The following editorial columns are optional. The corresponding master headers `ML`, `PÚBLICO`, `FAMILIA` and `REFERENCIA` also work:

| Column | Snapshot field | Maximum characters |
| --- | --- | --- |
| CONCENTRACION | concentration | 120 |
| DESCRIPCION | description | 1200 |
| FAMILIA_OLFATIVA | olfactoryFamily | 160 |
| NOTAS | notes | 600 |
| VOLUMEN | volume | 80 |
| PUBLICO | audience | 80 |
| REFERENCIA_OLFATIVA | olfactoryReference | 240 |

Blank optional values are omitted. The old export remains accepted for rollback and ignores its retired ranking and packaging fields. Enter a single volume in `ML`, including for gift sets; there is no separate packaging field. Unknown/duplicate headers, malformed row lengths, invalid values and missing images fail before replacing the snapshot. Fill editorial fields only from verified source material. No editorial values, stock levels or prices were inferred during this implementation.

Run `npm run sync:catalog -- <export.csv>`, review the snapshot diff, then run the checks below. Sheet changes are not automatically deployed.

## Hosting and metadata

The build creates static HTML metadata for home, catalog, selection and every published product, plus sitemaps, robots.txt and a 404 document. Product social images use the canonical WebP product photographs. The storefront canonical URLs, social links and sitemaps use the official `storeOrigin` in `src/site.js`. Vercel serves clean URLs from these files and returns the custom 404 document for unknown URLs. Selection is excluded from the sitemap and marked noindex.

Vite development and the Sites fallback still resolve application routes. Vercel's static routing and HTTP status behavior must also be checked in the deployed environment.

## Verification

```sh
npm audit --audit-level=high
npm run validate:catalog
npm run test:catalog
npm run validate:images
npm run test:images
npm run validate:gallery
npm run build
npm run test:sites
npm run test:metadata
```

Browser acceptance journeys:

1. Search `khamrah lattafa`, `9pm`, an accented name and an ID; verify counts, exact-name ranking and recovery from no results.
2. Filter Lattafa, move to page 2, open a product and return. Verify URL, filter controls, 24-card limit for two or four columns and 25-card limit for five columns, scroll position and focus. Repeat with browser Back/Forward and reload.
3. Save several products, reload, open selection, remove/undo, and inspect the WhatsApp message without sending it. Verify empty, corrupt-storage and unavailable-ID states.
4. At 320, 390, 768 and 1440 px, inspect overflow, readable cards, header, dialogs and 44 px controls. Check 200% text size, keyboard order, Escape, focus return and reduced motion.
5. Verify direct product URLs, metadata, sitemap, HTTP 404 and production asset loading after deployment.

Use these measurements for subsequent comparisons: catalog total height, first-card position, rendered card count and horizontal overflow. These are local layout metrics, not field Core Web Vitals or conversion measurements. No third-party analytics are introduced.

The 2026-09-21 local browser check at 390 x 844 measured a 5,154 px catalog page with 24 cards, versus the previous 13,714 px. The first card moved from 1,009 px to 489 px. The home page measured 5,109 px and category shortcuts started at 1,173 px, previously 4,721 px. Browser checks also covered 320/768/1440 px widths, enlarged text, search/history, detail return with restored focus, selection persistence/removal/undo, unavailable IDs and corrupt storage. Recheck these values when editorial content changes.
