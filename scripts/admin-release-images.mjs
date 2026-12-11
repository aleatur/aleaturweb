import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { IMAGE_RECIPE, prepareSource, renderVariant, sha256, variantPath } from "./lib/product-images.mjs";
import { GALLERY_RECIPE, galleryPath, gallerySizes, prepareGallerySource, renderPreparedGallery, validateGalleryAlpha } from "./lib/gallery-images.mjs";

const json = async (root, file) => JSON.parse(await readFile(path.join(root, file), "utf8"));
const save = (root, file, value, compact = false) => writeFile(path.join(root, file), JSON.stringify(value, null, compact ? 0 : 2) + "\n");
const ordered = (records) => records.sort((left, right) => left.id.localeCompare(right.id));

export function reviewedCrop(candidate, width, height) {
  const crop = candidate ?? { left: 0, top: 0, width, height };
  for (const key of ["left", "top", "width", "height"]) assert.ok(Number.isInteger(crop[key]), `Invalid crop ${key}`);
  assert.ok(crop.left >= 0 && crop.top >= 0 && crop.width > 0 && crop.height > 0, "Invalid crop area");
  assert.ok(crop.left + crop.width <= width && crop.top + crop.height <= height, "Crop exceeds the original image");
  return { left: crop.left, top: crop.top, width: crop.width, height: crop.height };
}

function safeGeneratedPath(file, id) {
  return new RegExp(`^products/(?:${id}\\.(?:avif|webp)|(?:gallery|responsive)/${id}-[0-9]+\\.(?:avif|webp))$`).test(file);
}

async function promoteFiles(root, files) {
  for (const file of files) {
    const target = path.join(root, "public", file.path);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, file.buffer);
  }
}

export async function prepareReleasePhotos({ root, photos, products, readPhoto, releaseId, now = new Date().toISOString() }) {
  assert.ok(Array.isArray(photos), "Missing photo changes");
  assert.equal(new Set(photos.map((photo) => photo.id)).size, photos.length, "Duplicate photo changes");
  const canonicalSources = await json(root, "docs/images/sources.json");
  const gallerySources = await json(root, "docs/images/gallery-sources.json");
  const canonicalOutputs = await json(root, "docs/images/outputs.json");
  const galleryOutputs = await json(root, "docs/images/gallery-outputs.json");
  assert.deepEqual(canonicalOutputs.recipe, IMAGE_RECIPE, "Canonical recipe changed");
  assert.deepEqual(galleryOutputs.recipe, GALLERY_RECIPE, "Gallery recipe changed");
  const changed = [];
  for (const photo of photos) {
    assert.match(photo.id, /^ALE-\d{4}$/);
    assert.equal(photo.id.length, 8, "Invalid product ID length");
    assert.ok(products.some((product) => product.id === photo.id && product.publish !== false), `Activá ${photo.id} para publicar su nueva foto. Podés conservarla en el borrador mientras tanto.`);
    const { bytes, metadata } = await readPhoto(photo.fileId);
    assert.equal(metadata.requestedFileId ?? metadata.id, photo.fileId, "Photo ID changed");
    assert.ok(bytes.length > 0 && bytes.length <= 20 * 1024 * 1024, "Photo must be at most 20 MiB");
    if (metadata.size) assert.equal(bytes.length, Number(metadata.size), "Photo size changed during download");
    const identity = metadata.appProperties?.aleaturId ?? /^ALE[ -]*(\d{4})\b/i.exec(metadata.name)?.[1]?.replace(/^(\d{4})$/, "ALE-$1");
    assert.equal(identity, photo.id, "Photo does not identify the selected product");
    const digest = sha256(bytes);
    if (photo.expectedSha256 !== undefined) {
      assert.match(photo.expectedSha256, /^[a-f0-9]{64}$/, "Invalid approved photo checksum");
      assert.equal(digest, photo.expectedSha256, "La foto cambió después de la revisión. Volvé a revisarla antes de publicar.");
    }
    if (metadata.sha256Checksum) assert.equal(digest, metadata.sha256Checksum, "Original photo checksum changed");
    const information = await sharp(bytes, { limitInputPixels: 40000000 }).metadata();
    assert.ok(["jpeg", "png", "webp", "heif"].includes(information.format), "Unsupported image format");
    assert.ok(!information.pages || information.pages === 1, "Animated photos are unsupported");
    const { width, height } = information.autoOrient;
    const crop = reviewedCrop(photo.crop, width, height);
    const kind = typeof photo.backgroundTreatment === "string" ? photo.backgroundTreatment : photo.backgroundTreatment?.kind;
    assert.ok(["native", "photograph"].includes(kind), "Choose native transparency or the complete photograph");
    const alpha = kind === "native";
    if (alpha) assert.equal(information.hasAlpha, true, "The original photo has no native transparency");
    const backgroundTreatment = { kind, reason: alpha
      ? "Native source transparency and complete product framing approved in Aleatur Admin before publication."
      : "Complete photographic presentation and framing approved in Aleatur Admin before publication." };
    const extension = information.format === "jpeg" ? "jpg" : information.format === "heif" ? "avif" : information.format;
    const file = `admin/${metadata.migratedSource ? digest : metadata.id}.${extension}`;
    const oldCanonical = canonicalSources.products.find((source) => source.id === photo.id);
    const oldGallery = gallerySources.products.find((source) => source.id === photo.id);
    const provenance = {
      ...(metadata.migratedSource ? { aleaturDriveSha256: digest } : {
        fileId: metadata.id,
        assetUrl: metadata.webViewLink ?? `https://drive.google.com/file/d/${metadata.id}/view`,
      }),
      retrievedAt: now,
      decision: "accepted",
      usagePermission: "Supplied and approved by an authorized Aleatur administrator for its catalog website.",
      match: `Original file explicitly identifies ${photo.id}; selection and full-product review recorded by publication ${releaseId}.`,
      ...(oldCanonical ? { previousSha256: oldCanonical.sha256, previousFile: oldCanonical.file, previousCollection: oldCanonical.collection ?? "archive" } : {}),
      ...(oldGallery?.backgroundTreatment ? { previousBackgroundTreatment: oldGallery.backgroundTreatment } : {}),
    };
    const common = { id: photo.id, collection: "acquired", file, sha256: digest, width, height, provenance };
    const { pixels, crop: canonicalCrop } = await prepareSource(bytes);
    const allow1200 = Math.max(canonicalCrop.width, canonicalCrop.height) >= 1200 * IMAGE_RECIPE.subjectRatio;
    const canonicalSource = { ...common, format: information.format, hasAlpha: information.hasAlpha, kind: "supplier-photograph", crop: canonicalCrop, cleanBackground: false, allow1200 };
    const gallerySource = { ...common, crop, alpha, reviewed: true, composition: crop.width < crop.height ? "vertical" : "horizontal", quality: Math.max(crop.width, crop.height) < 704 ? "card-use-only" : "ready", backgroundTreatment, reviewEvidence: `Aleatur Admin publication ${releaseId}`, backgroundReview: now };
    const canonicalFiles = [];
    const galleryFiles = [];
    const preparedFiles = [];
    for (const size of [...IMAGE_RECIPE.widths, ...(allow1200 ? [1200] : [])]) {
      for (const format of ["avif", "webp"]) {
        const buffer = await renderVariant(pixels, size, format);
        const record = { path: variantPath(photo.id, size, format), width: size, height: size, format, bytes: buffer.length, sha256: sha256(buffer) };
        canonicalFiles.push(record);
        preparedFiles.push({ ...record, buffer });
      }
    }
    const prepared = await prepareGallerySource(bytes, gallerySource);
    for (const size of gallerySizes(crop)) {
      for (const format of ["avif", "webp"]) {
        const buffer = await renderPreparedGallery(prepared, size, format);
        await validateGalleryAlpha(buffer, alpha, photo.id);
        const record = { path: galleryPath(photo.id, size.edge, format), ...size, format, bytes: buffer.length, sha256: sha256(buffer), alpha };
        galleryFiles.push(record);
        preparedFiles.push({ ...record, buffer });
      }
    }
    const canonicalOutput = { id: photo.id, sourceSha256: digest, encoder: sharp.versions, files: canonicalFiles };
    const galleryOutput = { id: photo.id, sourceSha256: digest, crop, alpha, backgroundTreatment, encoder: sharp.versions, files: galleryFiles };
    const previousFiles = [...(canonicalOutputs.products.find((item) => item.id === photo.id)?.files ?? []), ...(galleryOutputs.products.find((item) => item.id === photo.id)?.files ?? [])];
    changed.push({ id: photo.id, canonicalSource, gallerySource, canonicalOutput, galleryOutput, preparedFiles, previousFiles, previousMask: oldGallery?.backgroundTreatment?.mask?.file });
  }
  // Every requested original has been decoded and encoded before any published file is replaced.
  for (const change of changed) {
    await promoteFiles(root, change.preparedFiles);
    const currentFiles = new Set(change.preparedFiles.map((file) => file.path));
    for (const file of change.previousFiles) {
      assert.ok(safeGeneratedPath(file.path, change.id), "Unexpected previous photo path");
      if (!currentFiles.has(file.path)) await rm(path.join(root, "public", file.path), { force: true });
    }
    if (change.previousMask) {
      assert.equal(change.previousMask, `${change.id}.png`, "Invalid previous mask path");
      await rm(path.join(root, "docs/images/gallery-masks", change.previousMask), { force: true });
    }
    for (const [manifest, entry] of [[canonicalSources, change.canonicalSource], [gallerySources, change.gallerySource], [canonicalOutputs, change.canonicalOutput], [galleryOutputs, change.galleryOutput]]) {
      manifest.products = ordered([...manifest.products.filter((item) => item.id !== change.id), entry]);
    }
  }
  if (changed.length) {
    await save(root, "docs/images/sources.json", canonicalSources);
    await save(root, "docs/images/gallery-sources.json", gallerySources);
    await save(root, "docs/images/outputs.json", canonicalOutputs);
    await save(root, "docs/images/gallery-outputs.json", galleryOutputs);
    await save(root, "src/data/product-image-widths.json", Object.fromEntries(canonicalOutputs.products.map((product) => [product.id, product.files.filter((file) => file.format === "avif").map((file) => file.width)])), true);
    await save(root, "src/data/product-gallery.json", Object.fromEntries(galleryOutputs.products.map((output) => {
      const source = gallerySources.products.find((item) => item.id === output.id);
      return [output.id, { width: source.crop.width, height: source.crop.height, alpha: source.alpha, ...(source.background ? { background: source.background } : {}), sizes: output.files.filter((file) => file.format === "avif").map(({ edge, width: w, height: h }) => [edge, w, h]) }];
    })), true);
  }
  return { ids: changed.map((change) => change.id), files: changed.flatMap((change) => [...change.canonicalOutput.files, ...change.galleryOutput.files]) };
}
