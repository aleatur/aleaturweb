import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const responsivePath = /^products\/responsive\/(ALE-[0-9]{4})-[0-9]+\.(?:avif|webp)$/;

export async function getVercelImageOmissions(root, imageDirectory = path.join(root, "public"), productIds = null) {
  const json = async (file) => JSON.parse(await readFile(path.join(root, file), "utf8"));
  const gallery = await json("src/data/product-gallery.json");
  const outputs = await json("docs/images/outputs.json");
  const selected = productIds === null ? null : new Set(productIds);
  const omitted = new Set();

  for (const product of outputs.products) {
    if (selected && !selected.has(product.id)) continue;
    const image = gallery[product.id];
    if (!image) continue;
    assert.match(product.id, /^ALE-[0-9]{4}$/);
    assert.ok(Array.isArray(image.sizes) && image.sizes.length > 0, `Missing gallery sizes: ${product.id}`);

    // ProductImage selects the gallery before its square fallback. A declared
    // gallery must be complete before its unused square variants can be omitted.
    for (const size of image.sizes) {
      assert.ok(Array.isArray(size) && size.length === 3 && size.every((value) => Number.isSafeInteger(value) && value > 0), `Invalid gallery size: ${product.id}`);
      for (const format of ["avif", "webp"]) {
        const file = `products/gallery/${product.id}-${size[0]}.${format}`;
        const info = await stat(path.join(imageDirectory, file));
        assert.ok(info.isFile() && info.size > 0, `Missing gallery file: ${file}`);
      }
    }

    for (const file of product.files) {
      if (responsivePath.exec(file.path)?.[1] === product.id) omitted.add(file.path);
    }
  }

  return omitted;
}
