import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { generateKeyPairSync, verify } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import { githubAppJwt, dispatchRelease, getMainCommit } from "../server/admin/github.mjs";
import { reviewedCrop, prepareReleasePhotos } from "../scripts/admin-release-images.mjs";
import { allowedReleasePath, releaseOrigins, validateReleaseJob, restorePublicationFiles } from "../scripts/admin-release.mjs";
import { IMAGE_RECIPE, sha256 } from "../scripts/lib/product-images.mjs";
import { GALLERY_RECIPE } from "../scripts/lib/gallery-images.mjs";
import { validateProductImages } from "../scripts/validate-product-images.mjs";
import { validateGallery } from "../scripts/validate-gallery-images.mjs";

const releaseId = "80da461b-7e32-47d3-ac05-448c6e5b89db";
const product = { id: "ALE-0999", brand: "Fixture", name: "Reviewed perfume", publish: true, category: "PERFUMES", priority: null, image: "ALE-0999" };
const execute = promisify(execFile);

test("the release worker keeps its private API separate from public deployment verification", () => {
  const previous = process.env.PUBLIC_ORIGIN;
  delete process.env.PUBLIC_ORIGIN;
  try {
    const admin = "https://admin.aleaturperfumes.com.ar";
    const storefront = "https://www.aleaturperfumes.com.ar";
    assert.deepEqual(releaseOrigins(admin), { admin, public: storefront });
    assert.throws(() => releaseOrigins(admin, admin), /separate origins/);
    assert.throws(() => releaseOrigins(admin, "http://www.aleaturperfumes.com.ar"), /HTTPS/);
    assert.throws(() => releaseOrigins(admin, `${storefront}/catalogo`), /origin/);
  } finally {
    if (previous === undefined) delete process.env.PUBLIC_ORIGIN;
    else process.env.PUBLIC_ORIGIN = previous;
  }
});

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), "aleatur-admin-photo-test-"));
  for (const dir of ["docs/images", "src/data", "public/products/responsive", "public/products/gallery"]) await mkdir(path.join(root, dir), { recursive: true });
  const seed = {
    "docs/images/sources.json": { products: [] },
    "docs/images/gallery-sources.json": { products: [] },
    "docs/images/outputs.json": { schemaVersion: 1, recipe: IMAGE_RECIPE, encoder: { sharp: "0.35.4" }, products: [] },
    "docs/images/gallery-outputs.json": { schemaVersion: 1, recipe: GALLERY_RECIPE, encoder: { sharp: "0.35.4" }, products: [] },
    "src/data/product-image-widths.json": {},
    "src/data/product-gallery.json": {},
  };
  for (const [file, value] of Object.entries(seed)) await writeFile(path.join(root, file), JSON.stringify(value) + "\n");
  const bottle = await sharp({ create: { width: 30, height: 60, channels: 4, background: "#aa6644" } }).png().toBuffer();
  const bytes = await sharp({ create: { width: 50, height: 80, channels: 4, background: "#00000000" } }).composite([{ input: bottle, left: 10, top: 10 }]).png().toBuffer();
  const metadata = { id: "fixture-source", name: "ALE-0999 - Reviewed perfume.png", mimeType: "image/png", size: bytes.length, sha256Checksum: sha256(bytes), appProperties: { aleaturId: product.id } };
  return { root, bytes, metadata, readPhoto: async () => ({ bytes, metadata }), photo: { id: product.id, fileId: metadata.id, backgroundTreatment: { kind: "native" } } };
}

test("release boundaries reject code paths, missing identity and out-of-bounds crops", () => {
  assert.equal(allowedReleasePath("public/products/gallery/ALE-0001-280.avif"), true);
  assert.equal(allowedReleasePath("src/data/catalog.generated.json"), true);
  for (const name of ["src/App.jsx", "server/admin/auth.mjs", "public/products/../secret", ".github/workflows/ci.yml"]) assert.equal(allowedReleasePath(name), false);
  assert.deepEqual(reviewedCrop(undefined, 50, 80), { left: 0, top: 0, width: 50, height: 80 });
  assert.throws(() => reviewedCrop({ left: 0, top: 0, width: 51, height: 80 }, 50, 80), /exceeds/);
  const job = { id: releaseId, baseCommit: "a".repeat(40), products: [], photos: [] };
  assert.equal(validateReleaseJob(job, releaseId), job);
  assert.throws(() => validateReleaseJob({ ...job, id: "another" }, releaseId), /mismatch/);
  assert.throws(() => validateReleaseJob({ ...job, restoreCommit: "b".repeat(40) }, releaseId), /publication being reversed/);
});

test("approved native photo generates complete hashes and records its actual encoder", async () => {
  const f = await fixture();
  const load = async (file) => JSON.parse(await readFile(path.join(f.root, file), "utf8"));
  try {
    const result = await prepareReleasePhotos({ root: f.root, photos: [f.photo], products: [product], readPhoto: f.readPhoto, releaseId });
    assert.deepEqual(result.ids, [product.id]);
    const inventory = await load("docs/images/sources.json");
    const manifest = await load("docs/images/outputs.json");
    const galleryInventory = await load("docs/images/gallery-sources.json");
    const galleryManifest = await load("docs/images/gallery-outputs.json");
    assert.equal(manifest.encoder.sharp, "0.35.4");
    assert.deepEqual(manifest.products[0].encoder, sharp.versions);
    assert.equal(inventory.products[0].provenance.fileId, f.metadata.id);
    assert.equal(inventory.products[0].sha256, sha256(f.bytes));
    assert.equal(galleryInventory.products[0].backgroundTreatment.kind, "native");
    await validateProductImages({ catalog: [product], inventory, manifest, availability: await load("src/data/product-image-widths.json"), publicDir: path.join(f.root, "public") });
    await validateGallery({ catalog: [product], inventory: galleryInventory, manifest: galleryManifest, availability: await load("src/data/product-gallery.json"), publicDir: path.join(f.root, "public") });
    assert.equal((await readdir(path.join(f.root, "public/products"))).includes("ALE-0999.webp"), true);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("a later invalid source leaves the entire photo batch unpublished", async () => {
  const f = await fixture();
  try {
    const before = await readFile(path.join(f.root, "docs/images/outputs.json"), "utf8");
    await assert.rejects(prepareReleasePhotos({ root: f.root, photos: [f.photo, { ...f.photo, id: "ALE-0998" }], products: [product, { ...product, id: "ALE-0998" }], readPhoto: f.readPhoto, releaseId }), /does not identify/);
    assert.equal(await readFile(path.join(f.root, "docs/images/outputs.json"), "utf8"), before);
    assert.deepEqual(await readdir(path.join(f.root, "public/products/gallery")), []);
    assert.deepEqual(await readdir(path.join(f.root, "public/products/responsive")), []);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("photo replacement after review is rejected before any derivative is promoted", async () => {
  const f = await fixture();
  try {
    await assert.rejects(prepareReleasePhotos({ root: f.root, photos: [{ ...f.photo, expectedSha256: "0".repeat(64) }], products: [product], readPhoto: f.readPhoto, releaseId }), /cambió después de la revisión/);
    assert.deepEqual(await readdir(path.join(f.root, "public/products/gallery")), []);
    await assert.rejects(prepareReleasePhotos({ root: f.root, photos: [f.photo], products: [{ ...product, publish: false }], readPhoto: f.readPhoto, releaseId }), /Activá ALE-0999/);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("restoration checks current bytes and recovers only the selected generated files", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "aleatur-admin-restore-test-"));
  const git = async (...args) => (await execute("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { cwd: root })).stdout.trim();
  const original = "public/products/ALE-0999.webp";
  const introduced = "public/products/gallery/ALE-0999-280.avif";
  try {
    await mkdir(path.join(root, "public/products/gallery"), { recursive: true });
    await git("init", "--quiet");
    await writeFile(path.join(root, original), "before photo");
    await git("add", "--", original);
    await git("commit", "--quiet", "-m", "fixture: before publication");
    const before = await git("rev-parse", "HEAD");
    await writeFile(path.join(root, original), "after photo");
    await writeFile(path.join(root, introduced), "new variant");
    await git("add", "--", original, introduced);
    await git("commit", "--quiet", "-m", "fixture: publish photo");
    const after = await git("rev-parse", "HEAD");
    await writeFile(path.join(root, "unchanged-code.js"), "export const version = 1;\n");
    await git("add", "--", "unchanged-code.js");
    await git("commit", "--quiet", "-m", "fixture: later code update");
    await restorePublicationFiles(root, { restoreCommit: before, restoreFromCommit: after });
    assert.equal(await readFile(path.join(root, original), "utf8"), "before photo");
    await assert.rejects(readFile(path.join(root, introduced)), { code: "ENOENT" });
    assert.equal(await readFile(path.join(root, "unchanged-code.js"), "utf8"), "export const version = 1;\n");
    await git("add", "--", original, introduced);
    await git("commit", "--quiet", "-m", "fixture: later photo publication");
    await assert.rejects(restorePublicationFiles(root, { restoreCommit: before, restoreFromCommit: after }), /cambios posteriores/);
    await assert.rejects(restorePublicationFiles(root, { restoreCommit: after, restoreFromCommit: await git("rev-parse", "HEAD") }), /application code/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("GitHub App signs a bounded JWT and dispatches only the private release ID", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  const token = githubAppJwt({ appId: "123", privateKey: pem, now: 2000 });
  const [header, payload, signature] = token.split(".");
  assert.equal(verify("RSA-SHA256", Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, "base64url")), true);
  assert.deepEqual(JSON.parse(Buffer.from(payload, "base64url").toString()), { iat: 1970, exp: 2540, iss: "123" });
  const oldFetch = globalThis.fetch;
  const keys = ["ALEATUR_GITHUB_APP_ID", "ALEATUR_GITHUB_INSTALLATION_ID", "ALEATUR_GITHUB_APP_PRIVATE_KEY"];
  const old = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const calls = [];
  Object.assign(process.env, { ALEATUR_GITHUB_APP_ID: "123", ALEATUR_GITHUB_INSTALLATION_ID: "456", ALEATUR_GITHUB_APP_PRIVATE_KEY: pem });
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith("/access_tokens")) return Response.json({ token: "installation-fixture", expires_at: new Date(Date.now() + 3600000).toISOString() });
    if (url.endsWith("/git/ref/heads/main")) return Response.json({ object: { sha: "a".repeat(40) } });
    return new Response(null, { status: 204 });
  };
  try {
    assert.equal(await getMainCommit(), "a".repeat(40));
    await dispatchRelease(releaseId);
    const dispatch = calls.find((call) => call.url.endsWith("/dispatches"));
    assert.deepEqual(JSON.parse(dispatch.options.body), { ref: "main", inputs: { release_id: releaseId } });
    assert.equal(calls.filter((call) => call.url.endsWith("/access_tokens")).length, 1);
    await assert.rejects(dispatchRelease("unsafe\nvalue"), /inválida/);
  } finally {
    globalThis.fetch = oldFetch;
    for (const key of keys) { if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key]; }
  }
});

test("visibility jobs are rejected if they include unreviewed fields or other editorial content", () => {
  const change = { id: product.id, before: product, after: { ...product, publish: false }, reconcilePublish: true };
  const job = { id: releaseId, baseCommit: "a".repeat(40), products: [change], photos: [], home: null,
    visibility: [{ id: product.id, master: true, online: true, publish: false }] };
  assert.equal(validateReleaseJob(job, releaseId), job);
  assert.throws(() => validateReleaseJob({ ...job, photos: [{ id: product.id }] }, releaseId), /editorial content/);
  assert.throws(() => validateReleaseJob({ ...job, products: [{ ...change, after: { ...change.after, name: "Extra" } }] }, releaseId), /Unexpected fields/);
});
