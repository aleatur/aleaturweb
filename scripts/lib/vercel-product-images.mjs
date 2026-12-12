import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { useGallerySize } from "../../src/data/gallery-sizes.js";

const responsivePath = /^products\/responsive\/(ALE-[0-9]{4})-[0-9]+\.(?:avif|webp)$/;
const productImagePath = /^products\/(?:gallery\/|responsive\/)?(ALE-[0-9]{4})(?:-[0-9]+)?\.(?:avif|webp)$/;

async function referenceOmissions(imageDirectory) {
  const directory = path.join(imageDirectory, "references");
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const omitted = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".webp")) continue;
    let thumbnail;
    try {
      thumbnail = await stat(path.join(directory, "thumbnails", entry.name));
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    if (thumbnail.isFile() && thumbnail.size > 0) omitted.push(`references/${entry.name}`);
  }
  return omitted;
}

export async function getVercelImageOmissions(root, imageDirectory = path.join(root, "public"), productIds = null) {
  const json = async (file) => JSON.parse(await readFile(path.join(root, file), "utf8"));
  const gallery = await json("src/data/product-gallery.json");
  const outputs = await json("docs/images/outputs.json");
  const galleryOutputs = await json("docs/images/gallery-outputs.json");
  const catalog = await json("src/data/catalog.generated.json");
  assert.ok(Array.isArray(catalog), "Missing published catalog");
  const published = new Set();
  for (const product of catalog) {
    assert.match(product.id, /^ALE-[0-9]{4}$/);
    assert.equal(typeof product.publish, "boolean", `Invalid publication flag: ${product.id}`);
    if (product.publish) {
      assert.equal(product.image, product.id, `Invalid published image: ${product.id}`);
      published.add(product.id);
    }
  }
  const selected = productIds === null ? null : new Set(productIds);
  const omitted = new Set();

  for (const product of [...outputs.products, ...galleryOutputs.products]) {
    if (selected && !selected.has(product.id)) continue;
    if (published.has(product.id)) continue;
    assert.match(product.id, /^ALE-[0-9]{4}$/);
    for (const file of product.files) {
      assert.equal(productImagePath.exec(file.path)?.[1], product.id, `Invalid product image path: ${file.path}`);
      omitted.add(file.path);
    }
  }

  for (const product of outputs.products) {
    if (selected && !selected.has(product.id)) continue;
    if (!published.has(product.id)) continue;
    const image = gallery[product.id];
    if (!image) continue;
    assert.match(product.id, /^ALE-[0-9]{4}$/);
    assert.ok(Array.isArray(image.sizes) && image.sizes.length > 0, `Missing gallery sizes: ${product.id}`);

    // Verify every candidate advertised by ProductImage before removing files.
    const maximumEdge = image.sizes.at(-1)?.[0];
    for (const size of image.sizes) {
      assert.ok(Array.isArray(size) && size.length === 3 && size.every((value) => Number.isSafeInteger(value) && value > 0), `Invalid gallery size: ${product.id}`);
      for (const format of ["avif", "webp"]) {
        const file = `products/gallery/${product.id}-${size[0]}.${format}`;
        if (!useGallerySize(size[0], maximumEdge)) {
          omitted.add(file);
          continue;
        }
        const info = await stat(path.join(imageDirectory, file));
        assert.ok(info.isFile() && info.size > 0, `Missing gallery file: ${file}`);
      }
    }

    for (const file of product.files) {
      if (responsivePath.exec(file.path)?.[1] === product.id) omitted.add(file.path);
    }
  }

  if (selected === null) {
    for (const file of await referenceOmissions(imageDirectory)) omitted.add(file);
  }
  return omitted;
}
