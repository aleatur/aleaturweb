import { readFile, writeFile, mkdir, mkdtemp, rm, copyFile, rename, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { sha256, PILOT_IDS } from "./lib/product-images.mjs";
import { GALLERY_RECIPE, gallerySizes, galleryPath, prepareGallerySource, renderPreparedGallery, validateBackgroundTreatment, validateGalleryMask, validateGalleryAlpha } from "./lib/gallery-images.mjs";
import { isPathInside, resolveImageSource } from "./lib/image-source-paths.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const directoryFlags = new Set(["--source-dir", "--replacement-dir", "--acquired-dir", "--mask-dir", "--ids"]);
for (let i = 0; i < args.length; i++) {
  if (directoryFlags.has(args[i])) {
    if (!args[i + 1] || args[i + 1].startsWith("--")) throw new Error(`Provide a value for ${args[i]}`);
    i++;
  }
  else if (args[i] !== "--pilot") throw new Error(`Unknown option: ${args[i]}`);
}
const directory = (flag) => {
  const index = args.indexOf(flag);
  return index < 0 ? undefined : path.resolve(args[index + 1]);
};
const roots = { archive: directory("--source-dir"), verified: directory("--replacement-dir"), acquired: directory("--acquired-dir") };
const maskDirectory = directory("--mask-dir") ?? path.join(root, "docs/images/gallery-masks");
if (!Object.values(roots).some(Boolean)) throw new Error("Provide at least one source directory; acquired originals use --acquired-dir.");
const inventory = JSON.parse(await readFile(path.join(root, "docs/images/gallery-sources.json"), "utf8"));
if (args.includes("--pilot") && args.includes("--ids")) throw new Error("Choose --pilot or --ids");
const selectedIds = args.includes("--pilot") ? PILOT_IDS : args.includes("--ids") ? args[args.indexOf("--ids") + 1]?.split(",") : inventory.products.map((p) => p.id);
if (!selectedIds?.length || new Set(selectedIds).size !== selectedIds.length || selectedIds.some((id) => !inventory.products.some((p) => p.id === id))) throw new Error("Unknown or duplicate gallery IDs");
const sources = inventory.products.filter((p) => selectedIds.includes(p.id));
const manifestPath = path.join(root, "docs/images/gallery-outputs.json");
let previous = { products: [] };
try { previous = JSON.parse(await readFile(manifestPath, "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
if (sources.length !== inventory.products.length && previous.recipe && (JSON.stringify(previous.recipe) !== JSON.stringify(GALLERY_RECIPE) || JSON.stringify(previous.encoder) !== JSON.stringify(sharp.versions))) throw new Error("Regenerate all images after a recipe or encoder change");
const outputs = new Map(previous.products.map((p) => [p.id, p]));
const stage = await mkdtemp(path.join(tmpdir(), "aleatur-gallery-build-"));
try {
  const paths = new Map();
  const masks = new Map();
  for (const source of sources) {
    validateBackgroundTreatment(source);
    const resolved = resolveImageSource(source, roots);
    const input = await realpath(resolved.inputPath);
    const sourceRoot = await realpath(resolved.root);
    if (!isPathInside(sourceRoot, input)) throw new Error(`Source escapes directory through a link: ${source.id}`);
    const original = await readFile(input);
    if (sha256(original) !== source.sha256) throw new Error(`Source checksum mismatch: ${source.id}`);
    const metadata = await sharp(original).metadata();
    if (metadata.autoOrient.width !== source.width || metadata.autoOrient.height !== source.height) throw new Error(`Source dimensions mismatch: ${source.id}`);
    paths.set(source.id, input);
    if (source.backgroundTreatment?.kind === "mask") {
      let maskRoot;
      let maskPath;
      try {
        maskRoot = await realpath(maskDirectory);
        maskPath = await realpath(path.join(maskRoot, source.backgroundTreatment.mask.file));
      } catch (error) {
        if (error.code === "ENOENT") throw new Error(`Missing gallery mask for ${source.id}. Check ${maskDirectory} or provide --mask-dir.`);
        throw error;
      }
      if (!isPathInside(maskRoot, maskPath)) throw new Error(`Mask escapes directory through a link: ${source.id}`);
      const mask = await readFile(maskPath);
      masks.set(source.id, await validateGalleryMask(mask, source));
    }
  }
  for (let offset = 0; offset < sources.length; offset += 50) {
    const batch = sources.slice(offset, offset + 50);
    let next = 0;
    const results = await Promise.allSettled(Array.from({ length: Math.min(3, batch.length) }, async () => {
      while (next < batch.length) {
        const source = batch[next++];
        const input = await readFile(paths.get(source.id));
        if (sha256(input) !== source.sha256) throw new Error(`Source changed during generation: ${source.id}`);
        const prepared = await prepareGallerySource(input, source, masks.get(source.id));
        const files = [];
        for (const size of gallerySizes(source.crop)) for (const format of ["avif", "webp"]) {
          const bytes = await renderPreparedGallery(prepared, size, format);
          const name = galleryPath(source.id, size.edge, format);
          await validateGalleryAlpha(bytes, source.alpha, name);
          await writeFile(path.join(stage, path.basename(name)), bytes);
          files.push({ path: name, ...size, format, bytes: bytes.length, sha256: sha256(bytes), alpha: source.alpha });
        }
        outputs.set(source.id, { id: source.id, sourceSha256: source.sha256, crop: source.crop, alpha: source.alpha, ...(source.backgroundTreatment ? { backgroundTreatment: source.backgroundTreatment } : {}), files });
      }
    }));
    const failure = results.find((r) => r.status === "rejected");
    if (failure) throw failure.reason;
    console.log(`Prepared gallery batch ${Math.floor(offset / 50) + 1}: ${batch.length} products`);
  }
  await mkdir(path.join(root, "public/products/gallery"), { recursive: true });
  for (const source of sources) for (const file of outputs.get(source.id).files) await copyFile(path.join(stage, path.basename(file.path)), path.join(root, "public", file.path));
  // Remove only obsolete generated files attributed to this requested batch.
  const currentFiles = new Set([...outputs.values()].flatMap((p) => p.files.map((f) => f.path)));
  for (const product of previous.products.filter((p) => selectedIds.includes(p.id))) for (const file of product.files) {
    if (!currentFiles.has(file.path)) {
      if (!new RegExp(`^products/gallery/${product.id}-[0-9]+\\.(avif|webp)$`).test(file.path)) throw new Error("Invalid previous gallery path");
      await rm(path.join(root, "public", file.path), { force: true });
    }
  }
  const products = [...outputs.values()].sort((a, b) => a.id.localeCompare(b.id));
  const availability = Object.fromEntries(products.map((p) => {
    const source = inventory.products.find((s) => s.id === p.id);
    return [p.id, { width: source.crop.width, height: source.crop.height, alpha: source.alpha, ...(source.background ? { background: source.background } : {}), sizes: p.files.filter((f) => f.format === "avif").map(({ edge, width, height }) => [edge, width, height]) }];
  }));
  for (const [file, value] of [[manifestPath, { schemaVersion: 1, recipe: GALLERY_RECIPE, encoder: sharp.versions, products }], [path.join(root, "src/data/product-gallery.json"), availability]]) {
    await writeFile(file + ".tmp", JSON.stringify(value, null, file === manifestPath ? 2 : 0) + "\n");
    await rename(file + ".tmp", file);
  }
  console.log(`Gallery ready for ${products.length} products. Canonical pairs remain unchanged.`);
} finally { await rm(stage, { recursive: true, force: true }); }
