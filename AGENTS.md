# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

## Catalog imagery

The reviewed documentary and supplier images recorded in the source manifests are the definitive catalog images. Each product is identified by its catalog ID and has an `ALE-####.avif` plus an `ALE-####.webp` derivative. Preserve those pairings during integration; do not rescrape, substitute, or regenerate product imagery unless the user explicitly requests it.

The authorized responsive pipeline uses the checksum-verified historical sources recorded in `docs/images/sources.json`. Preserve the five previously verified source replacements. Generate each size directly from the selected source, retain the canonical 800 px pairs, and use 1200 px only where the reviewed source crop supports it. Keep complete packaging and sets, real colors and label details; never invent detail or apply automatic sharpening. Run `validate:images` and `test:images` after image changes. Follow `docs/image-optimization-plan.md` for generation, review and rollback.

The compact gallery uses `docs/images/gallery-sources.json` and source-sized, non-square derivatives in `public/products/gallery`. Show isolated products on charcoal using reviewed native alpha or a lossless, source-bound mask from `docs/images/gallery-masks/`. Compare the complete product against its original on dark, neutral and light surfaces. Protect white labels, liquid, caps, box interiors, disconnected set pieces, decorative artwork and watermarks. Record a photographic exception by ID when the complete presentation needs its original background. Before publishing replacements through the admin, check the actual catalog card on charcoal. Prefer a PNG or WebP with real transparency; do not keep an opaque backdrop without explicitly reviewing it as a photographic exception. Keep the opaque canonical fallback and social image. Prefer tighter empty-space framing over cutting or reconstructing a product. Any authorized online replacement or regeneration must establish exact product identity and record provenance. Do not infer volume, concentration, packaging or GTIN into the catalog. Keep five columns on wide desktop, two on mobile, 44 px controls and complete product names. Zoom must respect the available source detail. Run `validate:gallery` as well as the canonical image checks. Follow `docs/gallery-implementation.md`.

## Footer credit

Use the VNT signature with Host Grotesk, the official white logo, and a link to `https://vntagencia.com/r/aleatur`. Identify its anchor with `data-vnt-signature="aleatur"` and describe the destination as VNT's website in its accessible label. Keep it compact and responsive without displacing Aleatur's contact links. Follow the [canonical signature guide](https://github.com/agencia-vnt/VNT/blob/main/docs/signature.md). Use text/logo height/gap of 11/28/12 px from 768 px and 10/20/8 px below 768 px; retain the 44 px minimum interaction height. Let the credit wrap to its own right-aligned row when enlarged text no longer fits beside the brand, with contact links underneath.

## Catalog architecture

Use VNT's editorial grid, restrained typography, fine rules and image-led hierarchy as the reference for Aleatur. Use charcoal, ivory and champagne, natural vertical scrolling and full-color documentary photographs. On mobile product pages, identify the product before the photograph and keep the main consultation within reach on the initial screen at standard text size. Feature each product once on the home page.

Keep `/` as a concise editorial landing page and `/catalogo` as the complete discovery surface. The catalog uses search, category and brand filters plus explicit pages of at most 24 products; do not append the full inventory into one long page. Google Sheets remains the master source, `CATEGORIA_WEB` is the only product grouping field, and `PRIORIDAD_WEB` controls landing-page highlights only.

Use a minimal, restrained dark identity with neutral surfaces and subtle warm accents. Use clean sans-serif headings, natural line breaks, readable line height and compact navigation. Reserve the serif for the Aleatur wordmark; avoid oversized italic or overlapping hero typography. Selection should use simple product rows and one main consultation action, with an unboxed empty state. Do not show routine storage/account/reservation implementation explanations to shoppers. Prioritize accessible mobile controls, recoverable navigation and two-column mobile product grids when readable. Product details use stable `/producto/ALE-####` routes; `/seleccion` stores IDs locally without accounts, payments or stock reservation. Never invent editorial attributes or availability. Optional product attributes must come from the catalog master source.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.
