import assert from "node:assert/strict";
import test from "node:test";
import { createServer as createHttpServer } from "node:http";
import { generateKeyPairSync } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import admin from "../api/admin.js";
import { approvedPreviewImage, readApprovedPreviewImage } from "../server/admin/preview.mjs";
import { readPreviewImage } from "../server/admin/github.mjs";
import { homePreviewProducts } from "../src/admin/model.js";

const revision = "a".repeat(40);
const product = (id, extra = {}) => ({ id, name: "Perfume", brand: "Afnan", publish: true, image: id, category: "PERFUMES", ...extra });
const candidate = product("ALE-0002");
const options = () => ({
  id: candidate.id, revision, liveProducts: [product("ALE-0001")],
  draft: { products: [{ id: candidate.id, before: { ...candidate, publish: false }, after: candidate }], photos: [] },
  gallery: { [candidate.id]: { width: 500, height: 1000, alpha: true, sizes: [[144, 72, 144], [420, 210, 420], [704, 352, 704], [1000, 500, 1000]] } },
  imageWidths: { [candidate.id]: [160, 320, 800] },
});

test("home previews use public images only for live products and retain explicit Drive photo selections", () => {
  const live = product("ALE-0001"), proposed = product("ALE-0003"), hidden = product("ALE-0004", { publish: false });
  const result = homePreviewProducts([live, candidate, proposed, hidden], [{ id: proposed.id, fileId: "selected-file-id" }], [live]);
  assert.equal(result.length, 3);
  const byId = new Map(result.map((item) => [item.id, item]));
  assert.equal(byId.get(live.id).previewSrc, undefined);
  assert.equal(byId.get(candidate.id).previewSrc, "/api/admin?action=preview-photo&id=ALE-0002");
  assert.equal(byId.get(proposed.id).previewSrc, "/api/admin?action=photo&fileId=selected-file-id");
  assert.equal(byId.get(candidate.id).name, candidate.name);
});

test("approved previews select one declared WebP at the deployed revision", async () => {
  const selected = approvedPreviewImage(options());
  assert.deepEqual(selected, { id: candidate.id, path: "public/products/gallery/ALE-0002-1000.webp", revision });
  const bytes = Buffer.from("approved fixture");
  let request;
  assert.equal(await readApprovedPreviewImage(options(), async (input) => { request = input; return bytes; }), bytes);
  assert.deepEqual(request, selected);
  const small = options();
  small.gallery[candidate.id].sizes = [[144, 72, 144], [339, 170, 339]];
  assert.equal(approvedPreviewImage(small).path, "public/products/gallery/ALE-0002-339.webp");
  const canonical = options();
  canonical.gallery = {};
  assert.equal(approvedPreviewImage(canonical).path, "public/products/ALE-0002.webp");
});

test("approved previews reject IDs outside the saved draft and unavailable or malformed variants before accessing GitHub", async () => {
  const cases = [
    { id: "../ALE-0002" }, { id: "ALE-0002\n" }, { revision: "main" }, { revision: "a".repeat(40) + "\n" },
    { draft: { products: [], photos: [] } },
    { draft: { products: [{ id: candidate.id, after: { ...candidate, publish: false } }], photos: [] } },
    { draft: { products: [{ id: candidate.id, after: { ...candidate, image: "ALE-0003" } }], photos: [] } },
    { draft: { products: [{ id: candidate.id, after: candidate }], photos: [{ id: candidate.id, fileId: "new-file-id" }] } },
    { liveProducts: [candidate] }, { gallery: {}, imageWidths: {} },
    { gallery: { [candidate.id]: { sizes: [[704, -1, 704]] } } },
    { gallery: { [candidate.id]: { sizes: [["../800", 800, 800]] } } },
  ];
  let reads = 0;
  for (const change of cases) {
    await assert.rejects(readApprovedPreviewImage({ ...options(), ...change }, async () => { reads++; }));
  }
  assert.equal(reads, 0);
  await assert.rejects(readApprovedPreviewImage(options(), async () => { throw new Error("installation-token-private-key"); }),
    (error) => error.status === 503 && /foto aprobada/.test(error.message) && !/installation-token-private-key/.test(error.message));
});

test("GitHub preview reads validate the image path, deployed SHA and returned WebP without revealing credentials", async () => {
  const previousFetch = globalThis.fetch;
  const keys = ["ALEATUR_GITHUB_APP_ID", "ALEATUR_GITHUB_INSTALLATION_ID", "ALEATUR_GITHUB_APP_PRIVATE_KEY"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const bytes = Buffer.from("RIFF0000WEBPfixture");
  const selected = approvedPreviewImage(options());
  const calls = [];
  let response = { type: "file", path: selected.path, size: bytes.length, encoding: "base64", content: bytes.toString("base64") };
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/access_tokens")) return Response.json({ token: "private-fixture-token", expires_at: new Date(Date.now() + 3600000).toISOString() });
    assert.equal(url, `https://api.github.com/repos/aleatur/aleaturweb/contents/${selected.path}?ref=${revision}`);
    assert.equal(init.headers.Authorization, "Bearer private-fixture-token");
    return Response.json(response);
  };
  try {
    for (const key of keys) delete process.env[key];
    await assert.rejects(readApprovedPreviewImage(options()), (error) => error.status === 503 && /foto aprobada/.test(error.message));
    assert.equal(calls.length, 0);
    process.env.ALEATUR_GITHUB_APP_ID = "123";
    process.env.ALEATUR_GITHUB_INSTALLATION_ID = "456";
    process.env.ALEATUR_GITHUB_APP_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" });
    const invalid = [
      { id: "ALE-0002\n" }, { path: "public/products/gallery/ALE-0001-704.webp" },
      { path: "public/products/gallery/ALE-0002-704.avif" }, { path: "public/products/../secret.webp" },
      { path: "public/products/gallery/ALE-0002-704.webp\n" }, { revision: "main" },
    ];
    for (const change of invalid) await assert.rejects(readPreviewImage({ ...selected, ...change }));
    assert.equal(calls.length, 0);
    assert.deepEqual(await readPreviewImage(selected), bytes);
    assert.equal(calls.length, 2);
    const installation = JSON.parse(calls[0].init.body);
    assert.deepEqual(installation.repositories, ["aleaturweb"]);
    assert.deepEqual(installation.permissions, { actions: "write", contents: "write" });
    for (const change of [{ path: "other.webp" }, { size: bytes.length + 1 }, { size: 1024 * 1024 + 1 }, { encoding: "none" }, { type: "symlink" }, { content: "not image" }, { content: Buffer.from("unexpected format").toString("base64") }]) {
      const before = response;
      response = { ...response, ...change };
      await assert.rejects(readPreviewImage(selected));
      response = before;
    }
  } finally {
    globalThis.fetch = previousFetch;
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
  }
});

test("approved preview HTTP responses require a signed-in account and cannot be cached", async () => {
  const server = createHttpServer(admin);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/admin?action=preview-photo&id=ALE-0002`;
    const response = await fetch(url);
    assert.equal(response.status, 401);
    assert.match(response.headers.get("cache-control"), /private.*no-store/);
    assert.equal(response.headers.get("vercel-cdn-cache-control"), "no-store");
    assert.doesNotMatch(await response.text(), /token|private.key|RIFF/);
    const previous = process.env.VERCEL_ENV;
    process.env.VERCEL_ENV = "preview";
    try { assert.equal((await fetch(url)).status, 403); } finally {
      if (previous === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = previous;
    }
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test("a hidden product preview never requests a public derivative or responsive sources", async () => {
  const server = await createServer({ configFile: false, appType: "custom", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, watch: null }, esbuild: { jsx: "automatic" } });
  try {
    const { ProductImage } = await server.ssrLoadModule("/src/components/ProductImage.jsx");
    const hidden = homePreviewProducts([candidate], [], [])[0];
    const html = renderToStaticMarkup(createElement(ProductImage, { product: hidden, priority: true }));
    assert.match(html, /src="\/api\/admin\?action=preview-photo&amp;id=ALE-0002"/);
    assert.doesNotMatch(html, /srcset|<source|\/products\//i);
    assert.match(html, /width="800" height="800"/);
    const drive = homePreviewProducts([candidate], [{ id: candidate.id, fileId: "selected-file-id" }], [])[0];
    const driveHtml = renderToStaticMarkup(createElement(ProductImage, { product: drive }));
    assert.match(driveHtml, /action=photo&amp;fileId=selected-file-id/);
    assert.doesNotMatch(driveHtml, /preview-photo|srcset|\/products\//i);
  } finally { await server.close(); }
});
