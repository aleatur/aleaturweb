import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import test from "node:test";
import { products } from "../src/data/products.js";

const read = (file) => readFile(new URL(`../dist/client/${file}`, import.meta.url), "utf8");
test("every published product has a shareable static page and sitemap entry", async () => {
  const sitemap = await read("sitemap.xml");
  for (const product of products) {
    const html = await read(`producto/${product.id}.html`);
    assert.ok(html.includes(`<link rel="canonical" href="https://aleatur.vercel.app/producto/${product.id}"`));
    assert.ok(html.includes(`<meta property="og:image" content="https://aleatur.vercel.app/products/${product.id}.webp"`));
    assert.ok(html.includes('<script type="module"'));
    assert.ok(sitemap.includes(`/producto/${product.id}</loc>`));
    assert.ok(!html.includes('content="noindex'));
  }
  assert.equal((sitemap.match(/<loc>/g) ?? []).length, products.length + 2);
  assert.ok(!sitemap.includes("/seleccion"));
  assert.ok(!sitemap.includes("/admin"));
});
test("public routes have distinct titles and private selection is not indexed", async () => {
  assert.match(await read("catalogo.html"), /<title>Catálogo \| Aleatur<\/title>/);
  assert.match(await read("admin.html"), /Administración \| Aleatur/);
  assert.match(await read("admin.html"), /name="robots" content="noindex/);
  for (const [page, name] of [["index.html", "home"], ["catalogo.html", "catalog"]]) {
    const source = await readFile(new URL(`../src/data/${name}.generated.json`, import.meta.url));
    const digest = createHash("sha256").update(source).digest("hex");
    assert.ok((await read(page)).includes(`<meta name="aleatur-${name}-revision" content="${digest}"`));
  }
  assert.match(await read("seleccion.html"), /name="robots" content="noindex, follow"/);
  assert.match(await read("404.html"), /name="robots" content="noindex, follow"/);
  assert.match(await read("robots.txt"), /Sitemap: https:\/\/aleatur.vercel.app\/sitemap.xml/);
});
