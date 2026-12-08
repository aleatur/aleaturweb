import assert from "node:assert/strict";
import { readFile, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { sha256 } from "./lib/product-images.mjs";
import { GALLERY_RECIPE, gallerySizes, galleryPath, validateBackgroundTreatment, validateGalleryMask, validateGalleryAlpha } from "./lib/gallery-images.mjs";
import { isPathInside } from "./lib/image-source-paths.mjs";
import { validateInventoryCoverage, readImageVerificationScope, selectImageDecodes } from "./lib/catalog-inventory.mjs";

export async function validateGalleryMasks({ inventory, maskDir, selected }) {
  const sources = inventory.products.filter((source) => source.backgroundTreatment?.kind === "mask");
  for (const source of sources) validateBackgroundTreatment(source);
  if (!maskDir) {
    assert.equal(sources.length, 0, "Provide a mask directory for reviewed gallery masks");
    return;
  }
  let files;
  try {
    files = await readdir(maskDir);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    assert.equal(sources.length, 0, `Missing gallery mask directory: ${maskDir}`);
    return;
  }
  assert.deepEqual(files.sort(), sources.map((source) => source.backgroundTreatment.mask.file).sort(), "Missing or stale gallery masks");
  const root = await realpath(maskDir);
  for (const source of sources) {
    if (selected && !selected.has(source.id)) continue;
    const file = await realpath(path.join(root, source.backgroundTreatment.mask.file));
    assert.ok(isPathInside(root, file), `Mask escapes directory through a link: ${source.id}`);
    await validateGalleryMask(await readFile(file), source);
  }
}

export async function validateGallery({ catalog, inventory, manifest, availability, publicDir, maskDir, decodeIds }) {
  const ids = validateInventoryCoverage({ catalog, inventory, manifest, availability });
  assert.deepEqual(manifest.recipe, GALLERY_RECIPE, "Gallery recipe changed");
  const selected = selectImageDecodes(ids, decodeIds);
  await validateGalleryMasks({ inventory, maskDir, selected });
  const expected = [];
  let decoded = 0;
  for (const output of manifest.products) {
    const source = inventory.products.find((p) => p.id === output.id);
    assert.equal(output.sourceSha256, source.sha256, `Source mismatch: ${output.id}`);
    assert.equal(source.reviewed, true, `Visual review missing: ${output.id}`);
    validateBackgroundTreatment(source);
    assert.deepEqual(output.backgroundTreatment, source.backgroundTreatment, `Background treatment provenance mismatch: ${output.id}`);
    assert.ok(source.crop.left >= 0 && source.crop.top >= 0 && source.crop.width > 0 && source.crop.height > 0 && source.crop.left + source.crop.width <= source.width && source.crop.top + source.crop.height <= source.height, `Invalid crop: ${output.id}`);
    assert.deepEqual(output.crop, source.crop, `Gallery framing changed: ${output.id}`);
    assert.equal(output.alpha, source.alpha, `Gallery alpha policy changed: ${output.id}`);
    if (source.collection === "verified") {
      assert.equal(source.provenance.decision, "accepted");
      for (const key of ["pageUrl", "assetUrl", "retrievedAt", "match", "usagePermission", "previousSha256"]) assert.ok(source.provenance[key], `Missing provenance ${key}: ${output.id}`);
    }
    const sizes = gallerySizes(source.crop);
    assert.deepEqual(availability[output.id], { width: source.crop.width, height: source.crop.height, alpha: source.alpha, ...(source.background ? { background: source.background } : {}), sizes: sizes.map(({ edge, width, height }) => [edge, width, height]) }, `Stale dimensions: ${output.id}`);
    const names = sizes.flatMap((s) => ["avif", "webp"].map((format) => galleryPath(output.id, s.edge, format)));
    assert.deepEqual(output.files.map((f) => f.path), names, `Gallery pairs incomplete: ${output.id}`);
    for (const [index, file] of output.files.entries()) {
      const size = sizes[Math.floor(index / 2)];
      assert.equal(file.edge, size.edge);
      assert.equal(file.format, index % 2 ? "webp" : "avif");
      assert.equal(file.width, size.width); assert.equal(file.height, size.height);
      assert.equal(file.alpha, source.alpha);
      assert.ok(Number.isSafeInteger(file.bytes) && file.bytes > 0 && /^[a-f0-9]{64}$/.test(file.sha256), `Invalid gallery record: ${file.path}`);
      expected.push(path.basename(file.path));
      if (!selected.has(output.id)) continue;
      const bytes = await readFile(path.join(publicDir, file.path));
      assert.equal(bytes.length, file.bytes); assert.equal(sha256(bytes), file.sha256, `Gallery checksum mismatch: ${file.path}`);
      const m = await sharp(bytes).metadata();
      assert.equal(m.width, file.width); assert.equal(m.height, file.height);
      assert.equal(m.hasAlpha, source.alpha, `Unreviewed transparency: ${file.path}`);
      assert.equal(m.format, file.format === "avif" ? "heif" : "webp");
      await validateGalleryAlpha(bytes, source.alpha, file.path);
      decoded++;
    }
  }
  assert.deepEqual((await readdir(path.join(publicDir, "products/gallery"))).sort(), expected.sort(), "Missing or stale gallery files");
  const result = { products: ids.length, files: expected.length };
  return decodeIds === undefined ? result : { ...result, decoded };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const json = async (file) => JSON.parse(await readFile(path.join(root, file), "utf8"));
  const result = await validateGallery({ catalog: await json("src/data/catalog.generated.json"), inventory: await json("docs/images/gallery-sources.json"), manifest: await json("docs/images/gallery-outputs.json"), availability: await json("src/data/product-gallery.json"), publicDir: path.join(root, "public"), maskDir: path.join(root, "docs/images/gallery-masks"), decodeIds: readImageVerificationScope(process.argv.slice(2)) });
  console.log(`Validated gallery inventory: ${result.files} files for ${result.products} products; verified checksums and alpha on ${result.decoded ?? result.files}.`);
}
