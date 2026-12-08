import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { getVercelImageOmissions } from "../scripts/lib/vercel-product-images.mjs";
import { prepareVercelBuild } from "../scripts/prepare-vercel-build.mjs";

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "aleatur-vercel-build-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const files = {
    "products/ALE-0001.avif": "canonical avif",
    "products/ALE-0001.webp": "canonical webp",
    "products/responsive/ALE-0001-160.avif": "square avif",
    "products/responsive/ALE-0001-160.webp": "square webp",
    "products/gallery/ALE-0001-144.avif": "gallery avif",
    "products/gallery/ALE-0001-144.webp": "gallery webp",
    "products/ALE-0002.webp": "fallback canonical",
    "products/responsive/ALE-0002-320.avif": "fallback square avif",
    "products/responsive/ALE-0002-320.webp": "fallback square webp",
    "products/responsive/README.txt": "unrelated asset",
    "references/reference.webp": "reference",
    "index.html": "application",
  };
  for (const [file, contents] of Object.entries(files)) {
    const target = path.join(root, "public", file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
  await mkdir(path.join(root, "src/data"), { recursive: true });
  await mkdir(path.join(root, "docs/images"), { recursive: true });
  const gallery = { "ALE-0001": { width: 80, height: 144, sizes: [[144, 80, 144]] } };
  await writeFile(path.join(root, "src/data/product-gallery.json"), JSON.stringify(gallery));
  const products = ["ALE-0001", "ALE-0002"].map((id) => ({ id, files: Object.keys(files).filter((file) => file.includes(id)).map((file) => ({ path: file })) }));
  await writeFile(path.join(root, "docs/images/outputs.json"), JSON.stringify({ products }));
  await mkdir(path.join(root, "dist"));
  await cp(path.join(root, "public"), path.join(root, "dist/client"), { recursive: true });
  return { root, files, gallery };
}

test("Vercel omits only covered square variants and preserves source images and fallback products", async (t) => {
  const { root, files } = await fixture(t);
  const omitted = ["products/responsive/ALE-0001-160.avif", "products/responsive/ALE-0001-160.webp"];
  assert.deepEqual([...await getVercelImageOmissions(root)], omitted);
  const result = await prepareVercelBuild(root);
  assert.deepEqual(result, { files: 2, bytes: omitted.reduce((sum, file) => sum + Buffer.byteLength(files[file]), 0) });
  for (const [file, contents] of Object.entries(files)) {
    assert.equal(await readFile(path.join(root, "public", file), "utf8"), contents);
    if (omitted.includes(file)) await assert.rejects(readFile(path.join(root, "dist/client", file)), { code: "ENOENT" });
    else assert.equal(await readFile(path.join(root, "dist/client", file), "utf8"), contents);
  }
  assert.deepEqual(await prepareVercelBuild(root), { files: 0, bytes: 0 });
});

test("an incomplete declared gallery fails before any square files are removed", async (t) => {
  const { root } = await fixture(t);
  await rm(path.join(root, "dist/client/products/gallery/ALE-0001-144.webp"));
  await assert.rejects(prepareVercelBuild(root), { code: "ENOENT" });
  assert.equal(await readFile(path.join(root, "dist/client/products/responsive/ALE-0001-160.avif"), "utf8"), "square avif");
  assert.equal(await readFile(path.join(root, "dist/client/products/responsive/ALE-0001-160.webp"), "utf8"), "square webp");
});

test("release verification can limit omission checks to the photos in that publication", async (t) => {
  const { root } = await fixture(t);
  await rm(path.join(root, "public/products/gallery/ALE-0001-144.webp"));
  assert.deepEqual([...await getVercelImageOmissions(root, path.join(root, "public"), ["ALE-0002"])], []);
  await assert.rejects(getVercelImageOmissions(root, path.join(root, "public"), ["ALE-0001"]), { code: "ENOENT" });
});

test("invalid gallery sizes and empty image files cannot qualify square variants for omission", async (t) => {
  const { root, gallery } = await fixture(t);
  const availability = path.join(root, "src/data/product-gallery.json");
  await writeFile(availability, JSON.stringify({ "ALE-0001": { sizes: [["../../outside", 80, 144]] } }));
  await assert.rejects(prepareVercelBuild(root), /Invalid gallery size/);
  await writeFile(availability, JSON.stringify(gallery));
  await writeFile(path.join(root, "dist/client/products/gallery/ALE-0001-144.webp"), "");
  await assert.rejects(prepareVercelBuild(root), /Missing gallery file/);
});
