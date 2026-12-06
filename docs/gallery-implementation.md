# Compact product gallery

Implemented on 2026-09-21 against baseline `700fd6adf08d5afb89b4f911862f1ea2ffe4e896`.

## Reviewed product cutouts

The completed December 6, 2026 review covers all 502 catalog IDs. The gallery uses **483 source-bound masks** and **19 native alpha channels**. Each ID has an explicit decision in the [source inventory](images/gallery-sources.json). ALE-0219, Imperium, now uses a separately verified clean photograph of the 100 ml Eau de Parfum presentation. Its prior watermarked photograph remains archived. The 800 px social images and square fallback pairs use their original white canvas.

The final 177-photo batch preserves the reviewed original pixels through lossless alpha masks. The project library contains the masks, per-ID review records and comparisons on charcoal, gray and white in `04 Media/01 Productos/2026-12-06 recortes catalogo restante`. Among the 325 previously transparent entries, ALE-0025 now uses the manufacturer's verified Amber Oud Gold Edition 120 ml Eau de Parfum photograph, SKU AHP1049.

The charcoal image surface is shared across the home page, cards, selection, detail view and zoom. Cutouts have breathing room around their silhouette. Photographic exceptions use their reviewed surround. The gallery keeps the 5-column wide desktop and 2-column mobile layouts and the source-limited zoom.

### Image review and reproducibility

The 225 archived originals, 3 verified gallery replacements and 60 supplier JPEGs matched the SHA-256 values in the gallery inventory. The supplier originals were recovered into the external collection `04 Media/01 Productos/2026-12-05 fotos proveedor`. Resolve these locations from the machine-local project context. The `collections` and `maskCollection` fields in the inventory use paths relative to that library.

Candidate masks were prepared from the oriented originals using IS-Net locally. The model checksum is recorded in the inventory. The chosen masks are the reproducible inputs to Sharp. A fresh build can use the committed [lossless masks](images/gallery-masks/) without running inference. The project library holds a second copy, the per-ID review log and comparison sheets. Gallery generation verifies the original and mask hashes, dimensions and approved crop before encoding. CI verifies the committed masks, every encoded pair and the browser availability data.

Each ID was compared at card size against the documentary image. The pilot covered glass, white packaging, native alpha, limited detail, a complete set and a supplier image. Enlarged comparisons exposed lettering, pale liquid and metallic faces that became translucent. **47 masks were refined**, including the carton and all four foreground bottles of ALE-0200, the cream artwork in ALE-0107/ALE-0109 and the printed tree on ALE-0130. Native source alpha is used for ALE-0056, ALE-0104, ALE-0146, ALE-0151, ALE-0231, ALE-0235 and ALE-0238.

From the repository root, with the library location set locally, the full gallery can be reproduced using Node 22 and the locked Sharp toolchain.

```powershell
$inventory = Get-Content -LiteralPath docs/images/gallery-sources.json -Raw -Encoding UTF8 | ConvertFrom-Json
$archive = Join-Path $libraryRoot $inventory.collections.archive
$verified = Join-Path $libraryRoot $inventory.collections.verified
$acquired = Join-Path $libraryRoot $inventory.collections.acquired
npm run generate:gallery -- --source-dir "$archive" --replacement-dir "$verified" --acquired-dir "$acquired"
npm run validate:gallery
```

For a new photo, verify the catalog ID and source hash, inspect the oriented crop, then choose native alpha, a reviewed mask or a photographic exception. Compare the whole product on charcoal, white and neutral gray at card size and at its actual zoom limit. Keep package artwork, fine lettering, disconnected pieces and watermarks. For a mask, commit the 8-bit grayscale PNG named for the ID in `docs/images/gallery-masks/` and record both hashes, tool and rationale. Save a copy with the project library. Update the source record, generate the approved variants and run the [acceptance checks](product-background-removal-plan.md#5-validar-y-cerrar-el-inventario). A recipe or encoder change requires a full gallery run.

For rollback, restore the pre-cutout deployment for `f158155` and revert the release commit as a unit. The UI, source decisions, masks, encoded files and gallery availability must refer to the same version. Verify the home, catalog, detail, zoom and selection routes after deployment.

### Cutout acceptance measurements

At the earlier 288-product baseline, all 2,672 AVIF/WebP files were decoded and compared with their approved alpha at the encoded dimensions. The lowest intersection-over-union of the visible silhouette was 99.51% (alpha threshold 128). The largest mean absolute alpha difference was 1.66 levels or less on the 0–255 scale. The reference for a masked photo was its approved source mask. Native images used their original alpha and the retained photograph used full opacity.

The browser measurements below request and decode the same 24 catalog photos with a cold cache, a 900 px viewport height and the stated device pixel ratio (DPR). Transfer figures are encoded image bodies. The baseline was measured on the preceding production version and the cutouts on the production build served locally.

| Width | Baseline bytes, DPR 1 / 2 | Cutout bytes, DPR 1 / 2 | Grid height before / after |
| ---: | ---: | ---: | ---: |
| 320 px | 34,852 / 80,845 | 61,492 / 134,391 | 3,940 / 3,464 px |
| 390 px | 80,845 / 144,045 | 134,391 / 220,968 | 3,832 / 3,884 px |
| 768 px | 144,045 / 210,377 | 220,968 / 264,049 | 6,092 / 6,144 px |
| 1440 px | 80,845 / 210,377 | 134,391 / 264,049 | 2,015 / 2,037 px |

The alpha plane accounts for the additional transfer at 320 px/DPR 1. A controlled encode of the same cutouts, dimensions and AVIF settings took 61,492 bytes with transparency and 34,797 bytes composited on the display color. Raising encoder effort from 5 to 7 saved 1,294 bytes across the 24 transparent images. The shipped version preserves transparency and uses the reviewed quality settings. All eight cases loaded 24 photos with no horizontal overflow or failed image requests. Measured layout shift was below 0.0003 in the local build.

## Aleatur supplier photographs, 2026-12-05

All 60 JPEGs in the supplier's Google Drive folder `Aleatur - Fotos de fragancias` are used on the site. They cover 51 existing product pages and nine additions. The first six additions were ALE-0327, ALE-0364, ALE-0366, ALE-0410, ALE-0414 and ALE-0430. The remaining three are listed below. Each addition has a published row in the master sheet's Web tab. The two source manifests record the original filenames, checksums and previous source references.

The untitled photograph shows Rose Mystery Intense (ALE-0033). The new photographs also identify the two Club de Nuit Intense presentations (ALE-0039 and ALE-0040), the pink Rave Now Women bottle (ALE-0260), and Khair Confection (ALE-0239). The full supplier frames are used for the gallery. The canonical and responsive pairs use the existing white-canvas recipe.

| Supplied photograph | Published product |
| --- | --- |
| Victoria Secret Pure Seduction.jpg | ALE-0550, Pure Seduction Shimmer. The bottle label identifies the Shimmer variant. |
| Toro Pour Homme.jpg | ALE-0513, Toro Pour Homme. Aleatur enabled publication of its existing master record. |
| Nuevo - Lattafa Badee al Oud Amethyst Vision.jpg | ALE-0551, Badee Al Oud Amethyst Vision. Aleatur lists this supplier presentation under the name on the bottle. |

To reproduce this batch, keep the accepted JPEGs under their original filenames in `2026-12-05 fotos proveedor` beneath the `collections.acquired` directory. Pass the collection root as `--acquired-dir` to both generators with the matching `--ids`. The output manifests record the exact Sharp 0.35.4 encoder used for this subset.

## Initial gallery scope, 2026-09-21

The inventory remains 279 products, with the catalog master, IDs, categories, featured priorities and 24-product pagination unchanged. The gallery now uses reviewed non-square source crops. Five columns fit wide desktop screens; four fit intermediate desktop screens; mobile retains two columns. Complete names and 44 px actions remain visible. Hero, featured cards, detail, selection thumbnails and deferred zoom use the same image contract.

`images/gallery-sources.json` separates composition from quality and records an action for every ID. Its review references cover all six batches in `images/gallery-review/`. A source's pixel count alone does not establish photographic quality or justify replacement. Images classified `card-use-only` remain usable at catalog scale; zoom stops at the generated source dimensions.

| Requirement | Result and evidence |
| --- | --- |
| Inventory of all 279 IDs | Composition, quality, action, source checksum, crop and review sheet per ID in `gallery-sources.json` |
| Better sources and provenance | Three higher-resolution replacements: ALE-0001, ALE-0161, ALE-0175; ALE-0164 is a byte-identical manufacturer confirmation |
| Background treatment | Seven reviewed tighter crops; original photographic background retained for glass and reflections; native alpha preserved for ALE-0056 only |
| Compare two layouts | Same 12 real products in compact vertical and horizontal cards; screenshots and measurements retained |
| Integrate every context | Home hero/featured, paginated catalog, detail, source-limited zoom and selection thumbnails |
| Validate quality and performance | 279 source records, 2,426 gallery derivatives, original 2,294 images independently validated; browser matrix and functional checks below |
| Rollout and reversibility | Generation in batches of at most 50; originals and canonical 800 px pairs preserved; release is a normal Git/Vercel deployment |

## Sources and faithful treatment

New originals belong in the external project library, in `04 Media/01 Productos/2026-09-21 fuentes verificadas galeria`. That collection contains four originals and `provenance.json`. Existing documentary collections are read-only. The local library root is routed through `docs/project-context.local.md`, which must remain unversioned.

The accepted sources are [Afnan 9 AM](https://afnan.com/products/9-am), [Lattafa Khamrah](https://lattafa.com/product/khamrah/) and [Lattafa Mashrabya](https://lattafa.com/product/mashrabya/). Their bottle shape, cap, front lettering and colors match the documentary reference. [Khamrah Waha](https://lattafa.com/product/khamrah-waha/) downloaded with the same checksum as the archived source; it is not counted as a quality upgrade. The manifest records source page, exact asset URL, date, dimensions, checksum, matching evidence and available usage information. It does not infer catalog volume, concentration or GTIN.

The seven tighter crops are ALE-0005, ALE-0011, ALE-0021, ALE-0152, ALE-0155, ALE-0232 and ALE-0233. They remove outer photographic space while keeping the full product and its real background. The surrounding tile uses the reviewed photographic background color. ALE-0102, ALE-0211 and ALE-0259 already had adequate framing; their backgrounds and reflections remain. ALE-0058 has an alpha channel in the original but no useful transparency in the approved crop, so its gallery output is explicitly opaque.

No generative reconstruction, sharpening, label repainting or synthetic detail was used. The original canonical images remain the fallback and social-sharing images.

## Source exceptions

| ID(s) | Decision |
| --- | --- |
| ALE-0039 | Keep the documentary image. The generic catalog name does not establish the gender/concentration variant needed to choose another Club de Nuit Intense photo. |
| ALE-0260 | Keep the documentary image. Its black bottle/box overlaps ALE-0258 despite the name "Rave Now Women"; confirm the master variant before replacement. |
| ALE-0112 | Keep the pink-cap documentary image. Official Tubbees alternatives include promotional artwork; the US candidate also changes the cap color. |
| ALE-0269 | Keep the existing Bare Vanilla presentation. The current official photograph shows a different label/packaging design. |
| ALE-0107 | Keep the documentary Karseell image. The secondary candidate includes different artwork and its provenance is insufficient to establish a clean replacement. |
| ALE-0079 | Low detail remains. Official Odyssey Wild One candidates were inspected, but exact packaging/volume correspondence cannot be established from the small documentary reference. |
| ALE-0095, ALE-0098 | Existing watermarks remain; obtain a clean verified source instead of erasing them. |
| ALE-0219 | Replaced the historical marked photograph with a verified clean Imperium 100 ml Eau de Parfum source; preserved the previous source hash and archived original. |
| ALE-0033, ALE-0107, ALE-0109, ALE-0130, ALE-0228, ALE-0239 | Existing artwork/text remains visible; replacement is queued, not invented. |
| ALE-0238 | Preserve the existing upper cap pixels and tight source edge. Manufacturer alternatives are promotional artwork and do not improve the catalog frame. |

These are explicit retained-source exceptions. They are not evidence of an exact stock presentation. New replacement attempts must resolve identity before changing the image; this release does not change master product data. Candidate URLs and decisions are in `images/gallery-source-decisions.json`.

## Layout pilot

The pilot uses ALE-0001, ALE-0161, ALE-0039, ALE-0107, ALE-0112, ALE-0269, ALE-0129, ALE-0242, ALE-0260, ALE-0200, ALE-0065 and ALE-0279, covering bottles, jars, narrow mists and box/set compositions.

| Viewport | Vertical A, 12 products | Horizontal B, 12 products |
| --- | ---: | ---: |
| 320 px | 1,618 px | 2,064 px |
| 390 px | 1,828 px | 2,064 px |
| 768 px | 2,938 px | 1,440 px |
| 1440 px | 1,162 px | 1,112 px |

B is denser at tablet width but its narrower image column substantially shrinks boxes and sets. A preserves two mobile columns and scales to five desktop columns. The final 24-product desktop page, rather than the incomplete last row of a 12-product pilot, is the acceptance measurement. Compare [A desktop](images/gallery-review/pilot-a-desktop.webp), [B desktop](images/gallery-review/pilot-b-desktop.webp), [A mobile](images/gallery-review/pilot-a-mobile.webp) and [B mobile](images/gallery-review/pilot-b-mobile.webp).

## Measured acceptance

Chromium, viewport height 900 px, device pixel ratios 1 and 2, cache disabled, identical first 24 catalog products. All 24 images are deliberately decoded for a comparable complete-batch budget; this is not an initial-fold transfer or field Core Web Vitals measurement. Image bytes are encoded resource body bytes, excluding headers and non-image resources.

| Width / DPR | Before image bytes | After image bytes | Reduction |
| --- | ---: | ---: | ---: |
| 320 / 1 | 37,276 | 34,852 | 6.5% |
| 320 / 2 | 87,945 | 80,845 | 8.1% |
| 390 / 1 | 87,945 | 80,845 | 8.1% |
| 390 / 2 | 149,842 | 144,045 | 3.9% |
| 768 / 1 | 149,842 | 144,045 | 3.9% |
| 768 / 2 | 277,887 | 210,377 | 24.3% |
| 1440 / 1 | 87,945 | 80,845 | 8.1% |
| 1440 / 2 | 277,887 | 210,377 | 24.3% |

At 1440 px, batch height decreases from 2,663.13 to 1,951.94 px (-26.7%). At 320 and 390 px, height is unchanged; at 768 px it decreases by 48 px. The desktop photograph envelope retains at least 90% of its former long dimension, with materially larger subjects in the seven corrected background crops. New photographic angles are visually reviewed separately from this geometric envelope comparison.

All eight matrix cases have no horizontal overflow and measured CLS 0. Functional checks cover home, catalog, filtered results, detail, zoom and selection at 320/390/768/1440 px; pagination replaces rather than appends products, filters and ID lookup work, selection persists, zoom is deferred, Escape closes it and focus returns to the opener. Browser checks confirm source-capped zoom and at least 44 px control height. Automated suites cover catalog data, responsive image decoding/identity, hosting and metadata.

The built JavaScript changes from 83.17 to 90.16 kB gzip, including per-product intrinsic dimensions and gallery variants. The image-byte reductions above do not claim a reduction of every page's total payload. The old image files remain for fallback and rollback, increasing deployed asset storage without requesting both galleries in the browser.

See [before desktop](images/gallery-review/before-desktop.webp), [after desktop](images/gallery-review/after-desktop.webp), [after mobile](images/gallery-review/after-mobile.webp), and `images/gallery-measurements.json` for the reviewed evidence.

## Reproduction and checks

```powershell
npm run generate:gallery -- --source-dir "<archived originals>" --replacement-dir "<verified gallery collection>"
npm run validate:gallery
npm run validate:images
npm run validate:catalog
npm run test:images
npm run test:catalog
npm run build
npm run test:sites
npm run test:metadata
```

`--pilot` generates the 12 pilot IDs; `--ids ALE-0001,ALE-0161` generates a reviewed subset. A recipe/toolchain change requires a full run. The generator preflights requested source checksums, encodes into an OS temporary directory, processes at most 50 products per batch and promotes only after all requested encodes succeed. It removes only obsolete gallery files attributed to those requested IDs. It does not mutate originals or canonical pairs.

Gallery long-edge candidates are 144, 280, 420, 704, 1056 and 1200 px, capped by the actual source crop. Width descriptors always use the encoded width, not the long edge. AVIF quality 54 and WebP quality 84 were reviewed at output size. Validators check exact IDs, source/crop/alpha correspondence, pair completeness, full decoding, hashes, browser dimensions and stale files. CI runs both gallery and original-image validators.

To repeat browser measurements, use a clean Agent Browser session at the listed viewports/DPRs, disable cache, navigate to `/catalogo`, decode the 24 images, sum product resource `encodedBodySize`, measure `.catalog-grid`, inspect image bounds and record layout shifts. Keep the same font/loading state and batch; record any deliberate eager loading.

Rollback: revert the gallery integration commits as one reviewed change and redeploy, or promote the previously verified Vercel deployment for baseline `700fd6a`. Original source collections, canonical 800 px pairs and the earlier responsive pipeline are preserved. Do not delete the verified-source collection during rollback.
