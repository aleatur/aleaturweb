import sharp from "sharp";
import assert from "node:assert/strict";
import { sha256 } from "./product-images.mjs";

export const GALLERY_RECIPE = {
  version: 2,
  longEdges: [144, 280, 420, 704, 1056, 1200],
  avif: { quality: 54, effort: 5, chromaSubsampling: "4:4:4" },
  webp: { quality: 84, effort: 5, smartSubsample: true },
};

export function gallerySizes(crop) {
  const maximum = Math.min(1200, Math.max(crop.width, crop.height));
  const edges = [...new Set([...GALLERY_RECIPE.longEdges.filter((edge) => edge < maximum), maximum])];
  return edges.map((edge) => ({
    edge,
    width: Math.max(1, Math.round(crop.width * edge / Math.max(crop.width, crop.height))),
    height: Math.max(1, Math.round(crop.height * edge / Math.max(crop.width, crop.height))),
  }));
}

export function galleryPath(id, edge, format) {
  return `products/gallery/${id}-${edge}.${format}`;
}

export function validateBackgroundTreatment(source) {
  const treatment = source.backgroundTreatment;
  if (!treatment) return;
  assert.equal(source.reviewed, true, `Visual review missing: ${source.id}`);
  assert.ok(["native", "mask", "photograph"].includes(treatment.kind), `Unknown background treatment: ${source.id}`);
  assert.ok(typeof treatment.reason === "string" && treatment.reason.trim(), `Background treatment needs a reason: ${source.id}`);
  assert.equal(source.alpha, treatment.kind !== "photograph", `Background treatment alpha mismatch: ${source.id}`);
  if (treatment.kind === "mask") {
    const mask = treatment.mask;
    assert.ok(mask && mask.file === `${source.id}.png`, `Invalid mask filename: ${source.id}`);
    assert.match(mask.sha256, /^[a-f0-9]{64}$/, `Invalid mask checksum: ${source.id}`);
    assert.equal(mask.sourceSha256, source.sha256, `Mask source mismatch: ${source.id}`);
    assert.ok(typeof mask.tool === "string" && mask.tool.trim(), `Mask tool missing: ${source.id}`);
  }
}

export async function validateGalleryMask(input, source) {
  validateBackgroundTreatment(source);
  const mask = source.backgroundTreatment?.mask;
  assert.ok(mask && input, `Mask input missing: ${source.id}`);
  assert.equal(sha256(input), mask.sha256, `Mask checksum mismatch: ${source.id}`);
  const metadata = await sharp(input).metadata();
  assert.equal(metadata.format, "png", `Mask must be PNG: ${source.id}`);
  assert.equal(metadata.hasAlpha, false, `Mask must contain grayscale alpha values: ${source.id}`);
  assert.equal(metadata.depth, "uchar", `Mask must use 8-bit alpha: ${source.id}`);
  assert.equal(metadata.width, source.width, `Mask width mismatch: ${source.id}`);
  assert.equal(metadata.height, source.height, `Mask height mismatch: ${source.id}`);
  const { data, info } = await sharp(input).toColourspace(metadata.space === "b-w" ? "b-w" : "srgb").raw().toBuffer({ resolveWithObject: true });
  assert.ok(info.channels === 1 || info.channels === 3, `Mask must be grayscale: ${source.id}`);
  if (info.channels === 3) {
    let grayscale = true;
    for (let offset = 0; offset < data.length; offset += 3) {
      if (data[offset] !== data[offset + 1] || data[offset] !== data[offset + 2]) {
        grayscale = false;
        break;
      }
    }
    assert.ok(grayscale, `Mask must be grayscale: ${source.id}`);
  }
  let transparent = false;
  let visible = false;
  for (let offset = 0; offset < data.length; offset += info.channels) {
    const alpha = data[offset];
    if (alpha <= 32) transparent = true;
    if (alpha >= 192) visible = true;
    if (transparent && visible) break;
  }
  assert.ok(visible, `Mask is empty or has no sufficiently visible product: ${source.id}`);
  assert.ok(transparent, `Mask has no transparency that clears the background: ${source.id}`);
  return { input, width: source.width, height: source.height, sha256: mask.sha256, sourceSha256: source.sha256 };
}

function validateAlphaPixels(data, expectedAlpha, label) {
  if (!expectedAlpha) return;
  let transparent = false;
  let visible = false;
  for (let offset = 3; offset < data.length; offset += 4) {
    if (data[offset] <= 32) transparent = true;
    if (data[offset] >= 192) visible = true;
    if (transparent && visible) break;
  }
  assert.ok(transparent, `Gallery has no effective transparency: ${label}`);
  assert.ok(visible, `Gallery product is empty: ${label}`);
}

export async function validateGalleryAlpha(input, expectedAlpha, label) {
  const { data } = await sharp(input).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  validateAlphaPixels(data, expectedAlpha, label);
}

export async function prepareGallerySource(input, source, mask) {
  validateBackgroundTreatment(source);
  let image = sharp(input).autoOrient().toColourspace("srgb");
  if (source.backgroundTreatment?.kind === "mask") {
    assert.ok(mask, `Mask input missing: ${source.id}`);
    assert.equal(mask.sha256, source.backgroundTreatment.mask.sha256, `Mask checksum mismatch: ${source.id}`);
    assert.equal(mask.sourceSha256, source.sha256, `Mask source mismatch: ${source.id}`);
    assert.equal(mask.width, source.width, `Mask width mismatch: ${source.id}`);
    assert.equal(mask.height, source.height, `Mask height mismatch: ${source.id}`);
    // The mask supplies the final alpha in original, oriented coordinates.
    const metadata = await image.metadata();
    assert.equal(metadata.autoOrient.width, source.width, `Source width mismatch: ${source.id}`);
    assert.equal(metadata.autoOrient.height, source.height, `Source height mismatch: ${source.id}`);
    const { data, info } = await image.removeAlpha().extract(source.crop).raw().toBuffer({ resolveWithObject: true });
    const croppedMask = await sharp(mask.input).extract(source.crop).extractChannel(0).raw().toBuffer();
    const prepared = await sharp(data, { raw: info }).joinChannel(croppedMask, { raw: { width: info.width, height: info.height, channels: 1 } }).raw().toBuffer({ resolveWithObject: true });
    validateAlphaPixels(prepared.data, true, source.id);
    return prepared;
  }
  image = image.extract(source.crop);
  image = source.alpha ? image.ensureAlpha() : image.flatten({ background: "#fff" }).removeAlpha();
  const prepared = await image.raw().toBuffer({ resolveWithObject: true });
  validateAlphaPixels(prepared.data, source.alpha, source.id);
  return prepared;
}

export function renderPreparedGallery(prepared, size, format) {
  return sharp(prepared.data, { raw: prepared.info }).resize(size.width, size.height, { fit: "fill", withoutEnlargement: true })[format](GALLERY_RECIPE[format]).toBuffer();
}

export async function renderGallery(input, source, size, format, maskInput) {
  const mask = source.backgroundTreatment?.kind === "mask" ? await validateGalleryMask(maskInput, source) : undefined;
  const prepared = await prepareGallerySource(input, source, mask);
  return renderPreparedGallery(prepared, size, format);
}
