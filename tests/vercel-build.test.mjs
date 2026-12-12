import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { getVercelImageOmissions } from "../scripts/lib/vercel-product-images.mjs";
import { inspectVercelBuild, prepareVercelBuild, storageProjection } from "../scripts/prepare-vercel-build.mjs";

test("the 90-build estimate warns at 8 decimal GB without blocking publication", () => {
  assert.deepEqual(storageProjection(80_000_000), { projected: 7_200_000_000, capacity: 100, warn: false });
  assert.equal(storageProjection(88_888_888).warn, false);
  assert.equal(storageProjection(88_888_889).warn, true);
});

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
    "products/ALE-0002.avif": "fallback canonical avif",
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
  await writeFile(path.join(root, "docs/images/gallery-outputs.json"), JSON.stringify({ products: products.map((product) => ({ ...product, files: product.files.filter((file) => file.path.startsWith("products/gallery/")) })) }));
  await writeFile(path.join(root, "src/data/catalog.generated.json"), JSON.stringify(products.map(({ id }) => ({ id, image: id, publish: true }))));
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

test("only a larger reviewed gallery pair can replace 1056 px, including during a panel release", async (t) => {
  const { root, gallery } = await fixture(t);
  const sizes = gallery["ALE-0001"].sizes;
  const manifest = path.join(root, "src/data/product-gallery.json");
  const paths = (edge) => ["avif", "webp"].map((format) => `products/gallery/ALE-0001-${edge}.${format}`);
  const addPair = async (edge) => {
    for (const file of paths(edge)) {
      await writeFile(path.join(root, "public", file), "source");
      await writeFile(path.join(root, "dist/client", file), "copy");
    }
  };
  sizes.push([704, 352, 704], [1056, 528, 1056]);
  await writeFile(manifest, JSON.stringify(gallery));
  await addPair(704);
  await addPair(1056);
  const selected = () => getVercelImageOmissions(root, undefined, ["ALE-0001"]);
  for (const file of paths(1056)) assert.equal((await selected()).has(file), false);
  sizes.push([1200, 600, 1200]);
  await writeFile(manifest, JSON.stringify(gallery));
  await assert.rejects(prepareVercelBuild(root), /1200\.avif/);
  await addPair(1200);
  const omitted = await selected();
  await prepareVercelBuild(root);
  for (const file of paths(1056)) {
    assert.ok(omitted.has(file));
    assert.equal(await readFile(path.join(root, "public", file), "utf8"), "source");
    await assert.rejects(readFile(path.join(root, "dist/client", file)), { code: "ENOENT" });
  }
  for (const file of [...paths(704), ...paths(1200)]) {
    assert.equal(await readFile(path.join(root, "dist/client", file), "utf8"), "copy");
  }
  assert.deepEqual(await prepareVercelBuild(root), { files: 0, bytes: 0 });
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

test("Vercel omits every derivative of unpublished IDs only from its package", async (t) => {
  const { root, files } = await fixture(t);
  await writeFile(path.join(root, "src/data/catalog.generated.json"), JSON.stringify([
    { id: "ALE-0001", image: "ALE-0001", publish: false },
    { id: "ALE-0002", image: "ALE-0002", publish: true },
  ]));
  const omitted = Object.keys(files).filter((file) => file.includes("ALE-0001"));
  assert.deepEqual([...await getVercelImageOmissions(root)].sort(), omitted.sort());
  const result = await prepareVercelBuild(root);
  assert.deepEqual(result, { files: omitted.length, bytes: omitted.reduce((sum, file) => sum + Buffer.byteLength(files[file]), 0) });
  for (const [file, contents] of Object.entries(files)) {
    assert.equal(await readFile(path.join(root, "public", file), "utf8"), contents);
    if (omitted.includes(file)) await assert.rejects(readFile(path.join(root, "dist/client", file)), { code: "ENOENT" });
    else assert.equal(await readFile(path.join(root, "dist/client", file), "utf8"), contents);
  }
  assert.deepEqual(await prepareVercelBuild(root), { files: 0, bytes: 0 });
});

test("the build reports retained bytes and blocks stray hidden images or incomplete public pairs", async (t) => {
  const { root, files } = await fixture(t);
  const removed = await prepareVercelBuild(root);
  const bytes = Object.values(files).reduce((total, file) => total + Buffer.byteLength(file), 0);
  assert.deepEqual(await inspectVercelBuild(root), { files: Object.keys(files).length - removed.files, bytes: bytes - removed.bytes });
  const stray = path.join(root, "dist/client/products/gallery/ALE-0999-144.webp");
  await writeFile(stray, "stray");
  await assert.rejects(inspectVercelBuild(root), /Unpublished product image/);
  await rm(stray);
  await writeFile(path.join(root, "dist/client/products/ALE-0002.avif"), "");
  await assert.rejects(inspectVercelBuild(root), /Missing canonical product image/);
});

test("republishing an ID restores its retained photo variants from unchanged public files", async (t) => {
  const { root, files } = await fixture(t);
  const catalog = path.join(root, "src/data/catalog.generated.json");
  await writeFile(catalog, "[]");
  await prepareVercelBuild(root);
  await cp(path.join(root, "public"), path.join(root, "dist/client"), { recursive: true });
  await writeFile(catalog, JSON.stringify([
    { id: "ALE-0001", image: "ALE-0001", publish: true },
    { id: "ALE-0002", image: "ALE-0002", publish: true },
  ]));
  await prepareVercelBuild(root);
  for (const file of Object.keys(files).filter((file) => file.includes("ALE-0001") && !file.startsWith("products/responsive/"))) {
    assert.equal(await readFile(path.join(root, "dist/client", file), "utf8"), files[file]);
  }
});

test("selected release checks omit hidden photos without requiring their gallery", async (t) => {
  const { root, files } = await fixture(t);
  await writeFile(path.join(root, "src/data/catalog.generated.json"), JSON.stringify([{ id: "ALE-0002", image: "ALE-0002", publish: true }]));
  await rm(path.join(root, "public/products/gallery/ALE-0001-144.webp"));
  const omitted = Object.keys(files).filter((file) => file.includes("ALE-0001"));
  assert.deepEqual([...await getVercelImageOmissions(root, undefined, ["ALE-0001"])].sort(), omitted.sort());
  assert.deepEqual([...await getVercelImageOmissions(root, undefined, ["ALE-0002"])], []);
  assert.deepEqual([...await getVercelImageOmissions(root, undefined, [])], []);
});

test("large references are omitted only when a nonempty matching thumbnail is packaged", async (t) => {
  const { root } = await fixture(t);
  const references = {
    "reference.webp": "paired source",
    "unpaired.webp": "unpaired source",
    "empty.webp": "source with empty thumbnail",
    "reference.png": "other source format",
    "thumbnails/reference.webp": "reviewed thumbnail",
    "thumbnails/empty.webp": "",
    "portraits/person.webp": "portrait",
  };
  for (const directory of ["public", "dist/client"]) {
    for (const [file, contents] of Object.entries(references)) {
      const target = path.join(root, directory, "references", file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, contents);
    }
  }
  const omitted = await getVercelImageOmissions(root);
  assert.ok(omitted.has("references/reference.webp"));
  for (const file of Object.keys(references).filter((file) => file !== "reference.webp")) assert.equal(omitted.has(`references/${file}`), false);
  assert.equal((await getVercelImageOmissions(root, undefined, ["ALE-0001"])).has("references/reference.webp"), false);
  await prepareVercelBuild(root);
  await assert.rejects(readFile(path.join(root, "dist/client/references/reference.webp")), { code: "ENOENT" });
  for (const [file, contents] of Object.entries(references)) {
    assert.equal(await readFile(path.join(root, "public/references", file), "utf8"), contents);
    if (file !== "reference.webp") assert.equal(await readFile(path.join(root, "dist/client/references", file), "utf8"), contents);
  }
  assert.deepEqual(await prepareVercelBuild(root), { files: 0, bytes: 0 });
});

test("invalid catalog or hidden image paths fail before any files are removed", async (t) => {
  const { root } = await fixture(t);
  const catalog = path.join(root, "src/data/catalog.generated.json");
  await writeFile(catalog, JSON.stringify([{ id: "ALE-0001", image: "ALE-0001", publish: "true" }]));
  await assert.rejects(prepareVercelBuild(root), /Invalid publication flag/);
  await writeFile(catalog, "[]");
  const outputs = path.join(root, "docs/images/outputs.json");
  for (const file of ["../outside.webp", "products/../outside.webp", "products/ALE-0002.webp", "products/gallery/ALE-0001-144.webp/../outside.webp"]) {
    await writeFile(outputs, JSON.stringify({ products: [{ id: "ALE-0001", files: [{ path: file }] }] }));
    await assert.rejects(prepareVercelBuild(root), /Invalid product image path/);
    assert.equal(await readFile(path.join(root, "dist/client/products/ALE-0001.webp"), "utf8"), "canonical webp");
  }
});
