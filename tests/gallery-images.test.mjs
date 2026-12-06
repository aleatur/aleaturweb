import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { mkdtemp, mkdir, writeFile, readFile, copyFile, symlink, access, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { tmpdir } from "node:os";
import { GALLERY_RECIPE, gallerySizes, galleryPath, renderGallery, validateBackgroundTreatment, validateGalleryMask, validateGalleryAlpha } from "../scripts/lib/gallery-images.mjs";
import { sha256 } from "../scripts/lib/product-images.mjs";
import { validateGallery } from "../scripts/validate-gallery-images.mjs";

test("gallery preserves disconnected packaging, native alpha and source resolution", async () => {
  const input = await sharp({ create: { width: 180, height: 120, channels: 4, background: "transparent" } }).composite([
    { input: { create: { width: 30, height: 80, channels: 4, background: "#dc2020" } }, left: 20, top: 20 },
    { input: { create: { width: 30, height: 60, channels: 4, background: "#2030dc" } }, left: 120, top: 30 },
  ]).png().toBuffer();
  const crop = { left: 10, top: 10, width: 150, height: 100 };
  assert.deepEqual(gallerySizes(crop).at(-1), { edge: 150, width: 150, height: 100 });
  for (const alpha of [true, false]) for (const format of ["avif", "webp"]) {
    const bytes = await renderGallery(input, { crop, alpha }, gallerySizes(crop).at(-1), format);
    const metadata = await sharp(bytes).metadata();
    assert.equal(metadata.width, 150); assert.equal(metadata.height, 100); assert.equal(metadata.hasAlpha, alpha);
    const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(data[3], alpha ? 0 : 255);
    const at = (x, y) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
    assert.ok(at(20, 30)[0] > 180 && at(20, 30)[2] < 80, "Bottle remains red");
    assert.ok(at(120, 40)[2] > 180 && at(120, 40)[0] < 80, "Disconnected box remains blue");
  }
  const sizes = gallerySizes({ width: 197, height: 475 });
  assert.deepEqual(sizes.map((s) => s.edge), [144, 280, 420, 475]);
  assert.ok(sizes.every((s) => s.width <= 197 && s.height <= 475));
});

test("gallery validation rejects missing review, changed framing, alpha and corrupted files", async () => {
  const publicDir = await mkdtemp(path.join(tmpdir(), "aleatur-gallery-test-"));
  try {
    await mkdir(path.join(publicDir, "products/gallery"), { recursive: true });
    const input = await sharp({ create: { width: 30, height: 60, channels: 3, background: "#ab4321" } }).png().toBuffer();
    const source = { id: "ALE-0001", collection: "archive", width: 30, height: 60, crop: { left: 0, top: 0, width: 30, height: 60 }, alpha: false, sha256: sha256(input), reviewed: true };
    const size = gallerySizes(source.crop)[0];
    const files = [];
    for (const format of ["avif", "webp"]) {
      const bytes = await renderGallery(input, source, size, format);
      const name = galleryPath(source.id, size.edge, format);
      await writeFile(path.join(publicDir, name), bytes);
      files.push({ path: name, ...size, format, alpha: false, bytes: bytes.length, sha256: sha256(bytes) });
    }
    const fixture = { catalog: [{ id: source.id }], inventory: { products: [source] }, manifest: { recipe: GALLERY_RECIPE, products: [{ id: source.id, sourceSha256: source.sha256, crop: { ...source.crop }, alpha: false, files }] }, availability: { [source.id]: { width: 30, height: 60, alpha: false, sizes: [[60, 30, 60]] } }, publicDir };
    assert.deepEqual(await validateGallery(fixture), { products: 1, files: 2 });
    source.reviewed = false; await assert.rejects(validateGallery(fixture), /Visual review/); source.reviewed = true;
    source.crop.left = 1; await assert.rejects(validateGallery(fixture), /Invalid crop/); source.crop.left = 0;
    source.width = 40; source.crop.left = 1; await assert.rejects(validateGallery(fixture), /framing changed/); source.width = 30; source.crop.left = 0;
    source.alpha = true; await assert.rejects(validateGallery(fixture), /alpha policy/); source.alpha = false;
    source.backgroundTreatment = { kind: "photograph", reason: "Retain photographed glass and reflections" };
    await assert.rejects(validateGallery(fixture), /provenance mismatch/);
    fixture.manifest.products[0].backgroundTreatment = { ...source.backgroundTreatment };
    assert.deepEqual(await validateGallery(fixture), { products: 1, files: 2 });
    await writeFile(path.join(publicDir, files[0].path), Buffer.alloc(files[0].bytes));
    await assert.rejects(validateGallery(fixture), /checksum mismatch/);
  } finally { await rm(publicDir, { recursive: true, force: true }); }
});

test("reviewed masks preserve white labels, partial alpha and disconnected packaging", async () => {
  const input = await sharp({ create: { width: 60, height: 80, channels: 3, background: "white" } }).composite([
    { input: { create: { width: 15, height: 50, channels: 3, background: "#dc2020" } }, left: 10, top: 15 },
    { input: { create: { width: 9, height: 10, channels: 3, background: "white" } }, left: 13, top: 30 },
    { input: { create: { width: 10, height: 40, channels: 3, background: "#2030dc" } }, left: 40, top: 30 },
  ]).png().toBuffer();
  const pixels = Buffer.alloc(60 * 80);
  for (let y = 15; y < 65; y++) for (let x = 10; x < 25; x++) pixels[y * 60 + x] = x === 10 ? 128 : 255;
  for (let y = 30; y < 70; y++) for (let x = 40; x < 50; x++) pixels[y * 60 + x] = 255;
  const mask = await sharp(pixels, { raw: { width: 60, height: 80, channels: 1 } }).toColourspace("b-w").png().toBuffer();
  const source = {
    id: "ALE-0999", width: 60, height: 80, crop: { left: 5, top: 5, width: 50, height: 70 },
    alpha: true, reviewed: true, sha256: sha256(input),
    backgroundTreatment: { kind: "mask", reason: "Preserve full bottle, white label and box", mask: { file: "ALE-0999.png", sha256: sha256(mask), sourceSha256: sha256(input), tool: "Synthetic review fixture" } },
  };
  for (const format of ["avif", "webp"]) {
    const bytes = await renderGallery(input, source, gallerySizes(source.crop).at(-1), format, mask);
    assert.deepEqual(bytes, await renderGallery(input, source, gallerySizes(source.crop).at(-1), format, mask));
    await validateGalleryAlpha(bytes, true, format);
    const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (x, y) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
    assert.equal(at(0, 0)[3], 0, "Exterior is transparent");
    assert.ok(at(5, 20)[3] >= 110 && at(5, 20)[3] <= 145, "Partial edge alpha remains");
    assert.ok(at(11, 30).every((v) => v > 235), "Enclosed white label remains opaque white");
    assert.ok(at(39, 35)[2] > 180 && at(39, 35)[3] > 240, "Disconnected blue box remains");
  }
  await assert.rejects(renderGallery(input, source, gallerySizes(source.crop)[0], "webp"), /Mask input missing/);
  await assert.rejects(validateGalleryMask(Buffer.alloc(10), source), /checksum mismatch/);
  assert.throws(() => validateBackgroundTreatment({ ...source, reviewed: false }), /Visual review/);
  assert.throws(() => validateBackgroundTreatment({ ...source, alpha: false }), /alpha mismatch/);
  assert.throws(() => validateBackgroundTreatment({ ...source, backgroundTreatment: { ...source.backgroundTreatment, mask: { ...source.backgroundTreatment.mask, file: "../ALE-0999.png" } } }), /filename/);
  assert.throws(() => validateBackgroundTreatment({ ...source, backgroundTreatment: { ...source.backgroundTreatment, mask: { ...source.backgroundTreatment.mask, sourceSha256: "0".repeat(64) } } }), /source mismatch/);
  for (const [background, width, pattern] of [["black", 60, /empty/], ["white", 60, /no transparency/], ["#808080", 60, /sufficiently visible/], ["#123456", 60, /grayscale/], ["white", 59, /width mismatch/]]) {
    const candidate = await sharp({ create: { width, height: 80, channels: 3, background } }).png().toBuffer();
    const candidateSource = { ...source, backgroundTreatment: { ...source.backgroundTreatment, mask: { ...source.backgroundTreatment.mask, sha256: sha256(candidate) } } };
    await assert.rejects(validateGalleryMask(candidate, candidateSource), pattern);
  }
  const noisyPixels = Buffer.alloc(60 * 80);
  for (let index = 0; index < noisyPixels.length; index++) noisyPixels[index] = index % 2 ? 127 : 129;
  const noisyMask = await sharp(noisyPixels, { raw: { width: 60, height: 80, channels: 1 } }).toColourspace("b-w").png().toBuffer();
  const noisySource = { ...source, backgroundTreatment: { ...source.backgroundTreatment, mask: { ...source.backgroundTreatment.mask, sha256: sha256(noisyMask) } } };
  await assert.rejects(validateGalleryMask(noisyMask, noisySource), /sufficiently visible/);
});

test("mask coordinates follow source orientation and ineffective alpha is rejected", async () => {
  const input = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#dc2020" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const pixels = Buffer.alloc(20 * 40);
  for (let y = 10; y < 30; y++) for (let x = 5; x < 15; x++) pixels[y * 20 + x] = 255;
  const mask = await sharp(pixels, { raw: { width: 20, height: 40, channels: 1 } }).toColourspace("b-w").png().toBuffer();
  const source = { id: "ALE-0999", width: 20, height: 40, crop: { left: 0, top: 0, width: 20, height: 40 }, alpha: true, reviewed: true, sha256: sha256(input), backgroundTreatment: { kind: "mask", reason: "Mask uses oriented source coordinates", mask: { file: "ALE-0999.png", sha256: sha256(mask), sourceSha256: sha256(input), tool: "Synthetic orientation fixture" } } };
  for (const format of ["avif", "webp"]) {
    const bytes = await renderGallery(input, source, gallerySizes(source.crop)[0], format, mask);
    const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width, 20); assert.equal(info.height, 40);
    assert.equal(data[3], 0);
    assert.ok(data[(20 * info.width + 10) * 4 + 3] > 240);
    const opaque = await sharp({ create: { width: 20, height: 40, channels: 4, background: "white" } })[format]().toBuffer();
    const empty = await sharp({ create: { width: 20, height: 40, channels: 4, background: "transparent" } })[format]().toBuffer();
    const uniform = await sharp({ create: { width: 20, height: 40, channels: 4, background: { r: 220, g: 32, b: 32, alpha: 128 / 255 } } })[format]().toBuffer();
    const noisyPixels = Buffer.alloc(20 * 40 * 4, 220);
    for (let offset = 3; offset < noisyPixels.length; offset += 4) noisyPixels[offset] = offset % 8 === 3 ? 127 : 129;
    const noisy = await sharp(noisyPixels, { raw: { width: 20, height: 40, channels: 4 } })[format]().toBuffer();
    await assert.rejects(validateGalleryAlpha(opaque, true, format), /no effective transparency/);
    await assert.rejects(validateGalleryAlpha(empty, true, format), /product is empty/);
    await assert.rejects(validateGalleryAlpha(uniform, true, format), /no effective transparency/);
    await assert.rejects(validateGalleryAlpha(noisy, true, format), /no effective transparency/);
    const native = { ...source, backgroundTreatment: { kind: "native", reason: "Uniform alpha fixture must fail" } };
    await assert.rejects(renderGallery(uniform, native, gallerySizes(native.crop)[0], format), /no effective transparency/);
  }
});

test("gallery command preflights all masks and promotes matching provenance", async () => {
  const fixture = await mkdtemp(path.join(tmpdir(), "aleatur-gallery-command-test-"));
  try {
    for (const directory of ["scripts/lib", "docs/images", "src/data", "originals", "masks"]) await mkdir(path.join(fixture, directory), { recursive: true });
    for (const file of ["generate-gallery-images.mjs", "validate-gallery-images.mjs", "lib/gallery-images.mjs", "lib/product-images.mjs", "lib/image-source-paths.mjs", "lib/catalog-inventory.mjs"]) {
      await copyFile(new URL(`../scripts/${file}`, import.meta.url), path.join(fixture, "scripts", file));
    }
    await symlink(fileURLToPath(new URL("../node_modules", import.meta.url)), path.join(fixture, "node_modules"), process.platform === "win32" ? "junction" : "dir");
    const input = await sharp({ create: { width: 20, height: 30, channels: 3, background: "#dc2020" } }).png().toBuffer();
    const pixels = Buffer.alloc(20 * 30);
    for (let y = 5; y < 25; y++) for (let x = 5; x < 15; x++) pixels[y * 20 + x] = 255;
    const mask = await sharp(pixels, { raw: { width: 20, height: 30, channels: 1 } }).toColourspace("b-w").png().toBuffer();
    const sources = ["ALE-0998", "ALE-0999"].map((id) => ({ id, file: "source.png", collection: "archive", width: 20, height: 30, crop: { left: 0, top: 0, width: 20, height: 30 }, alpha: true, reviewed: true, sha256: sha256(input), backgroundTreatment: { kind: "mask", reason: "Reviewed command fixture", mask: { file: `${id}.png`, sha256: sha256(mask), sourceSha256: sha256(input), tool: "Synthetic command fixture" } } }));
    await writeFile(path.join(fixture, "originals/source.png"), input);
    for (const source of sources) await writeFile(path.join(fixture, "masks", source.backgroundTreatment.mask.file), mask);
    const saveInventory = () => writeFile(path.join(fixture, "docs/images/gallery-sources.json"), JSON.stringify({ products: sources }));
    const run = (maskArgs = ["--mask-dir", path.join(fixture, "masks")]) => promisify(execFile)(process.execPath, [path.join(fixture, "scripts/generate-gallery-images.mjs"), "--source-dir", path.join(fixture, "originals"), ...maskArgs]);
    const validate = () => promisify(execFile)(process.execPath, [path.join(fixture, "scripts/validate-gallery-images.mjs")]);
    sources[1].backgroundTreatment.mask.sha256 = "0".repeat(64);
    await saveInventory();
    await assert.rejects(run([]), /Missing gallery mask/);
    await assert.rejects(run(), /Mask checksum mismatch/);
    await assert.rejects(access(path.join(fixture, "public")), { code: "ENOENT" });
    await assert.rejects(access(path.join(fixture, "docs/images/gallery-outputs.json")), { code: "ENOENT" });
    sources[1].backgroundTreatment.mask.sha256 = sha256(mask);
    await saveInventory();
    await run();
    const json = async (file) => JSON.parse(await readFile(path.join(fixture, file), "utf8"));
    const manifest = await json("docs/images/gallery-outputs.json");
    assert.deepEqual(manifest.products[1].backgroundTreatment, sources[1].backgroundTreatment);
    const catalog = sources.map(({ id }) => ({ id }));
    assert.deepEqual(await validateGallery({ catalog, inventory: { products: sources }, manifest, availability: await json("src/data/product-gallery.json"), publicDir: path.join(fixture, "public"), maskDir: path.join(fixture, "masks") }), { products: 2, files: 4 });
    await writeFile(path.join(fixture, "src/data/catalog.generated.json"), JSON.stringify(catalog));
    await assert.rejects(validate(), /Missing gallery mask directory/);
    const committedMasks = path.join(fixture, "docs/images/gallery-masks");
    await mkdir(committedMasks);
    for (const source of sources) await copyFile(path.join(fixture, "masks", source.backgroundTreatment.mask.file), path.join(committedMasks, source.backgroundTreatment.mask.file));
    await run([]);
    await validate();
    await writeFile(path.join(committedMasks, "ALE-1000.png"), mask);
    await assert.rejects(validate(), /Missing or stale gallery masks/);
    await rm(path.join(committedMasks, "ALE-1000.png"));
    await writeFile(path.join(committedMasks, sources[0].backgroundTreatment.mask.file), Buffer.alloc(mask.length));
    await assert.rejects(validate(), /Mask checksum mismatch/);
    await writeFile(path.join(committedMasks, sources[0].backgroundTreatment.mask.file), mask);
    sources[0].width = 21;
    await saveInventory();
    await assert.rejects(validate(), /Mask width mismatch/);
    sources[0].width = 20;
    await saveInventory();
    await rm(path.join(committedMasks, sources[0].backgroundTreatment.mask.file));
    await assert.rejects(validate(), /Missing or stale gallery masks/);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
