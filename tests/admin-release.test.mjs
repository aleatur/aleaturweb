import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, mkdir, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { generateKeyPairSync, verify } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import { githubAppJwt, dispatchRelease, getMainCommit } from "../server/admin/github.mjs";
import { reviewedCrop, prepareReleasePhotos } from "../scripts/admin-release-images.mjs";
import { allowedReleasePath, releaseOrigins, validateReleaseJob, restorePublicationFiles, verifyProduction, assertCurrentMain, assertPhotoValidationScope, assertRecoverablePublication, publicationPushFailure, publicationValidationArgs } from "../scripts/admin-release.mjs";
import { prepareVercelBuild } from "../scripts/prepare-vercel-build.mjs";
import { IMAGE_RECIPE, sha256 } from "../scripts/lib/product-images.mjs";
import { GALLERY_RECIPE } from "../scripts/lib/gallery-images.mjs";
import { validateProductImages } from "../scripts/validate-product-images.mjs";
import { validateGallery } from "../scripts/validate-gallery-images.mjs";
import { readImageVerificationScope } from "../scripts/lib/catalog-inventory.mjs";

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

test("the release scopes file checks to approved IDs, but keeps full validation for restores", async () => {
  assert.deepEqual(publicationValidationArgs("validate:images", [product.id]), ["run", "validate:images", "--", "--decode-ids=ALE-0999"]);
  assert.deepEqual(publicationValidationArgs("validate:gallery", []), ["run", "validate:gallery", "--", "--decode-ids="]);
  assert.deepEqual(publicationValidationArgs("validate:gallery", undefined), ["run", "validate:gallery"]);
  assert.deepEqual(publicationValidationArgs("test:images", []), ["run", "test:images"]);
  assert.equal(readImageVerificationScope([]), undefined);
  assert.deepEqual(readImageVerificationScope(["--decode-ids="]), []);
  assert.throws(() => readImageVerificationScope(["--decode-ids=", "--decode-ids=ALE-0999"]), /one/);
  assert.doesNotThrow(() => assertPhotoValidationScope(["public/products/gallery/ALE-0999-280.avif", "docs/images/gallery-outputs.json", "docs/images/gallery-masks/ALE-0999.png"], [product.id]));
  assert.throws(() => assertPhotoValidationScope(["public/products/gallery/ALE-0998-280.avif"], [product.id]), /fuera/);
  assert.throws(() => assertPhotoValidationScope(["src/App.jsx"], [product.id]), /fuera/);
});

test("main drift stops a release and Git errors do not expose their command or output", async () => {
  const initial = "a".repeat(40), advanced = "b".repeat(40);
  await assert.doesNotReject(assertCurrentMain(".", initial, "antes de validar", async () => initial));
  await assert.rejects(assertCurrentMain(".", initial, "antes de validar", async () => advanced), /Main cambió antes de validar/);
  await assert.rejects(assertCurrentMain(".", initial, "antes del envío", async () => { throw new Error("secret"); }), { message: /No se pudo consultar main antes del envío/ });
  const failure = publicationPushFailure({ stderr: "non-fast-forward token=secret" });
  assert.match(failure, /avanzó/);
  assert.doesNotMatch(failure, /secret|token/);
  assert.match(publicationPushFailure({ stderr: "GH013 secret" }), /reglas del repositorio/);
  assert.match(publicationPushFailure({ stderr: "remote message with secret" }), /confirmar el envío/);
});

test("selective image checks still validate all metadata and read the selected bytes", async () => {
  const f = await fixture();
  const load = async (file) => JSON.parse(await readFile(path.join(f.root, file), "utf8"));
  try {
    await prepareReleasePhotos({ root: f.root, photos: [f.photo], products: [product], readPhoto: f.readPhoto, releaseId });
    const common = { catalog: [product], publicDir: path.join(f.root, "public") };
    for (const [validate, sources, outputs, availability] of [
      [validateProductImages, "docs/images/sources.json", "docs/images/outputs.json", "src/data/product-image-widths.json"],
      [validateGallery, "docs/images/gallery-sources.json", "docs/images/gallery-outputs.json", "src/data/product-gallery.json"],
    ]) {
      const opts = { ...common, inventory: await load(sources), manifest: await load(outputs), availability: await load(availability) };
      const files = opts.manifest.products[0].files;
      assert.equal((await validate({ ...opts, decodeIds: [product.id] })).decoded, files.length);
      await assert.rejects(validate({ ...opts, decodeIds: ["ALE-0998"] }), /missing from output/);
      await assert.rejects(validate({ ...opts, decodeIds: [product.id, product.id] }), /Duplicate/);
      await writeFile(path.join(opts.publicDir, files[0].path), "corrupt");
      assert.equal((await validate({ ...opts, decodeIds: [] })).decoded, 0);
      await assert.rejects(validate({ ...opts, decodeIds: [product.id] }), /byte|Expected/i);
      await assert.rejects(validate(opts), /byte|Expected/i);
      const bad = structuredClone(opts.manifest);
      bad.products[0].files[0].width++;
      await assert.rejects(validate({ ...opts, manifest: bad, decodeIds: [] }), /Expected/i);
    }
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
  const snapshot = "src/data/catalog.generated.json";
  const previousProduct = { id: "ALE-0200", name: "Yara My Collection", volume: "100 ml" };
  try {
    await mkdir(path.join(root, "public/products/gallery"), { recursive: true });
    await git("init", "--quiet");
    await mkdir(path.join(root, "src/data"), { recursive: true });
    await writeFile(path.join(root, snapshot), JSON.stringify([{ ...previousProduct, presentation: "4 × 25 ml" }]));
    await writeFile(path.join(root, original), "before photo");
    await git("add", "--", original, snapshot);
    await git("commit", "--quiet", "-m", "fixture: before publication");
    const before = await git("rev-parse", "HEAD");
    await writeFile(path.join(root, original), "after photo");
    await writeFile(path.join(root, introduced), "new variant");
    await writeFile(path.join(root, snapshot), JSON.stringify([previousProduct, { id: "ALE-0999" }]));
    await git("add", "--", original, introduced, snapshot);
    await git("commit", "--quiet", "-m", "fixture: publish photo", "-m", `Aleatur-Release: ${releaseId}`);
    const after = await git("rev-parse", "HEAD");
    await writeFile(path.join(root, "unchanged-code.js"), "export const version = 1;\n");
    await git("add", "--", "unchanged-code.js");
    await git("commit", "--quiet", "-m", "fixture: later code update");
    const updated = await git("rev-parse", "HEAD");
    await assertRecoverablePublication(root, releaseId, after, after);
    await assertRecoverablePublication(root, releaseId, after, updated);
    await assert.rejects(assertRecoverablePublication(root, releaseId, before, updated), /no pertenece/);
    await assert.rejects(assertRecoverablePublication(root, releaseId, after, before), /historial/);
    await restorePublicationFiles(root, { restoreCommit: before, restoreFromCommit: after });
    assert.equal(await readFile(path.join(root, original), "utf8"), "before photo");
    assert.deepEqual(JSON.parse(await readFile(path.join(root, snapshot), "utf8")), [previousProduct]);
    await assert.rejects(readFile(path.join(root, introduced)), { code: "ENOENT" });
    assert.equal(await readFile(path.join(root, "unchanged-code.js"), "utf8"), "export const version = 1;\n");
    await git("add", "--", original, introduced);
    await git("commit", "--quiet", "-m", "fixture: later photo publication");
    await assert.rejects(assertRecoverablePublication(root, releaseId, after, await git("rev-parse", "HEAD")), /cambiaron/);
    await assert.rejects(restorePublicationFiles(root, { restoreCommit: before, restoreFromCommit: after }), /cambios posteriores/);
    await assert.rejects(restorePublicationFiles(root, { restoreCommit: after, restoreFromCommit: await git("rev-parse", "HEAD") }), /application code/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Vercel photo publication and undo verify retained images against their actual checksums", async () => {
  const f = await fixture();
  const output = path.join(f.root, "dist/client");
  const load = async (file) => JSON.parse(await readFile(path.join(f.root, file), "utf8"));
  const save = async (file, value) => writeFile(path.join(f.root, file), JSON.stringify(value) + "\n");
  const git = async (...args) => (await execute("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { cwd: f.root })).stdout.trim();
  const marker = async (id) => save("public/admin-release.json", {
    id,
    catalogSha256: sha256(await readFile(path.join(f.root, "src/data/catalog.generated.json"))),
    homeSha256: sha256(await readFile(path.join(f.root, "src/data/home.generated.json"))),
  });
  const build = async () => {
    await rm(output, { recursive: true, force: true });
    await cp(path.join(f.root, "public"), output, { recursive: true });
    const revision = await load("public/admin-release.json");
    await writeFile(path.join(output, "index.html"), `<meta name="aleatur-home-revision" content="${revision.homeSha256}" />`);
    await writeFile(path.join(output, "catalogo.html"), `<meta name="aleatur-catalog-revision" content="${revision.catalogSha256}" />`);
    await mkdir(path.join(output, "producto"), { recursive: true });
    for (const item of await load("src/data/catalog.generated.json")) {
      await writeFile(path.join(output, `producto/${item.id}.html`), `<meta property="og:image" content="/products/${item.id}.webp" />`);
    }
    return prepareVercelBuild(f.root);
  };
  const requested = [];
  const server = createServer(async (request, response) => {
    const route = new URL(request.url, "http://localhost").pathname;
    requested.push(route);
    const file = route === "/" ? "/index.html" : route === "/catalogo" || route.startsWith("/producto/") ? `${route}.html` : route;
    try {
      const target = path.resolve(output, `.${file}`);
      assert.ok(target.startsWith(output + path.sep));
      const bytes = await readFile(target);
      const type = { ".avif": "image/avif", ".webp": "image/webp", ".json": "application/json" }[path.extname(file)] ?? "text/html";
      response.writeHead(200, { "Content-Type": type });
      response.end(bytes);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  try {
    await prepareReleasePhotos({ root: f.root, photos: [f.photo], products: [product], readPhoto: f.readPhoto, releaseId });
    await save("src/data/catalog.generated.json", []);
    await save("src/data/home.generated.json", {});
    await marker("before-photo-publication");
    const originalHash = sha256(await readFile(path.join(f.root, "public/products/ALE-0999.webp")));
    await git("init", "--quiet");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "fixture: existing hidden photo");
    const before = await git("rev-parse", "HEAD");

    const replacement = await sharp(f.bytes).tint("#1166cc").png().toBuffer();
    const readPhoto = async () => ({ bytes: replacement, metadata: { ...f.metadata, size: replacement.length, sha256Checksum: sha256(replacement) } });
    await prepareReleasePhotos({ root: f.root, photos: [f.photo], products: [product], readPhoto, releaseId });
    await save("src/data/catalog.generated.json", [product]);
    await marker(releaseId);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "fixture: activate product with a new photo");
    const after = await git("rev-parse", "HEAD");
    assert.notEqual(sha256(await readFile(path.join(f.root, "public/products/ALE-0999.webp"))), originalHash);
    assert.equal((await build()).files, 6);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const verify = (id) => verifyProduction({ root: f.root, origin, id, photoIds: [product.id], productIds: [product.id], timeoutMs: 1000, intervalMs: 5 });
    const verifyVisibility = (id) => verifyProduction({ root: f.root, origin, id, visibilityIds: [product.id], timeoutMs: 1000, intervalMs: 5 });
    assert.deepEqual(await verifyProduction({ root: f.root, origin, id: releaseId, productIds: [product.id] }), { products: 1, photos: 0, verifiedFiles: 0 });
    assert.deepEqual(await verifyVisibility(releaseId), { products: 1, photos: 0, verifiedFiles: 0 });
    assert.deepEqual(await verify(releaseId), { products: 1, photos: 1, verifiedFiles: 4 });
    assert.equal(requested.some((route) => route.startsWith("/products/responsive/")), false);

    const galleryFile = (await load("docs/images/gallery-outputs.json")).products[0].files[0].path;
    await rm(path.join(output, galleryFile));
    await assert.rejects(verify(releaseId), /Falta la foto/);
    await cp(path.join(f.root, "public", galleryFile), path.join(output, galleryFile));
    const canonical = path.join(output, "products/ALE-0999.webp");
    await rm(canonical);
    await assert.rejects(verifyVisibility(releaseId), /Falta la foto webp/);
    await writeFile(canonical, "previous deployment bytes");
    await assert.rejects(verify(releaseId), /otra versión/);

    await restorePublicationFiles(f.root, { restoreCommit: before, restoreFromCommit: after });
    assert.deepEqual(await load("src/data/catalog.generated.json"), []);
    assert.equal(sha256(await readFile(path.join(f.root, "public/products/ALE-0999.webp"))), originalHash);
    const restoreId = "d43eb792-d35a-4e9e-a57c-f56ff588c48a";
    await marker(restoreId);
    assert.equal((await build()).files, 10);
    requested.length = 0;
    assert.deepEqual(await verify(restoreId), { products: 1, photos: 1, verifiedFiles: 0 });
    assert.equal(requested.some((route) => route.startsWith("/products/")), false);
    await assert.rejects(readFile(canonical), { code: "ENOENT" });
    await verifyVisibility(restoreId);
    await writeFile(canonical, "old photo unexpectedly public");
    await assert.rejects(verifyVisibility(restoreId), /todavía sigue pública/);

    // Older products without a gallery still need every square fallback variant.
    await save("src/data/catalog.generated.json", [product]);
    await marker(restoreId);
    await save("src/data/product-gallery.json", {});
    await save("docs/images/gallery-outputs.json", { products: [] });
    assert.equal((await build()).files, 0);
    assert.deepEqual(await verify(restoreId), { products: 1, photos: 1, verifiedFiles: 8 });
    const fallback = path.join(output, "products/responsive/ALE-0999-160.avif");
    await rm(fallback);
    await assert.rejects(verify(restoreId), /Falta la foto/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(f.root, { recursive: true, force: true });
  }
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
