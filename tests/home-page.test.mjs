import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";
import gallery from "../src/data/product-gallery.json" with { type: "json" };
import { DEFAULT_HOME } from "../src/data/admin-content.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = Object.keys(gallery).slice(0, 2).map((id, i) => ({
  id, name: `Perfume ${i + 1}`, brand: "Aleatur", image: id, publish: true,
  category: i ? "INFANTIL" : "PERFUMES", priority: i + 1,
}));

for (const scenario of ["highlights", "no highlights", "unpublished"]) {
  const published = scenario !== "unpublished";
  test(`home page renders the ${scenario} catalog`, async () => {
    const cacheDir = await mkdtemp(path.join(tmpdir(), "aleatur-home-test-"));
    let server;
    try {
      server = await createServer({
        root,
        configFile: false,
        envFile: false,
        cacheDir,
        optimizeDeps: { noDiscovery: true, include: [] },
        plugins: [
          {
            name: "test-catalog-publication",
            enforce: "pre",
            load(id) {
              if (id.endsWith("/src/data/catalog.generated.json")) {
                return JSON.stringify(catalog.map((product) => ({
                  ...product, publish: published, priority: scenario === "no highlights" ? null : product.priority,
                })));
              }
            },
          },
          react(),
        ],
        server: { middlewareMode: true, watch: null, hmr: false },
      });
      const { HomePage } = await server.ssrLoadModule("/src/pages/HomePage.jsx");
      const html = renderToStaticMarkup(createElement(HomePage, { config: DEFAULT_HOME }));

      assert.match(html, /id="contacto"/);
      assert.match(html, /https:\/\/wa\.me\//);
      if (published) {
        assert.match(html, /id="hero-title"/);
        assert.match(html, /<small>Aleatur<\/small><span class="product-display-name">Perfume 1<\/span>/);
        const { featuredProducts } = await server.ssrLoadModule("/src/data/products.js");
        const cardIds = [...html.matchAll(/class="product-card" id="producto-(ALE-\d{4})"/g)].map((match) => match[1]);
        assert.deepEqual(cardIds, featuredProducts.slice(1, 6).map((product) => product.id));
        if (cardIds.length) {
          assert.match(html, /<h3 class="product-display-name"><a[^>]+>Perfume 2<\/a><\/h3>/);
          assert.ok(html.indexOf('id="category-title"') < html.indexOf('id="featured-title"'));
          assert.ok(!cardIds.includes(featuredProducts[0].id));
        } else {
          assert.doesNotMatch(html, /id="featured-title"/);
        }
        assert.doesNotMatch(html, /id="empty-catalog-title"/);
        const { categories } = await server.ssrLoadModule("/src/data/products.js");
        assert.equal(categories.length, new Set(catalog.map((product) => product.category)).size);
        assert.ok(categories.every((category) => category.count > 0));
        assert.equal((html.match(/class="category-card"/g) ?? []).length, categories.length);
        const { ProductImage } = await server.ssrLoadModule("/src/components/ProductImage.jsx");
        const product = { ...catalog.find((item) => item.publish), avif: "/products/ALE-0001.avif", webp: "/products/ALE-0001.webp" };
        const thumbnail = renderToStaticMarkup(createElement(ProductImage, { product, context: "selection" }));
        const image = gallery[product.image];
        for (const [edge, width] of image.sizes) {
          assert.ok(thumbnail.includes(`/gallery/${product.image}-${edge}.avif ${width}w`));
          assert.ok(thumbnail.includes(`/gallery/${product.image}-${edge}.webp ${width}w`));
        }
        assert.match(thumbnail, /loading="lazy"/);
        assert.match(thumbnail, /sizes="auto, \(max-width: 820px\)/);
        assert.ok(thumbnail.includes(`width="${image.width}" height="${image.height}"`));
        assert.match(thumbnail, /src="\/products\/ALE-0001.webp"/);
        const missingVariants = renderToStaticMarkup(createElement(ProductImage, { product: { ...product, image: "ALE-9999" } }));
        assert.doesNotMatch(missingVariants, /responsive\/ALE-9999/);
        assert.match(missingVariants, /\/products\/ALE-9999\.avif 800w/);
        const privatePhoto = renderToStaticMarkup(createElement(ProductImage, { product: { ...product, previewSrc: "/api/admin?action=photo&fileId=private_file_id", previewWidth: 600, previewHeight: 1000 } }));
        assert.match(privatePhoto, /src="\/api\/admin\?action=photo&amp;fileId=private_file_id"/);
        assert.match(privatePhoto, /width="600" height="1000"/);
        assert.doesNotMatch(privatePhoto, /srcSet=/);
        const unsafePhoto = renderToStaticMarkup(createElement(ProductImage, { product: { ...product, previewSrc: "https://example.com/private.png" } }));
        assert.doesNotMatch(unsafePhoto, /example\.com/);
        if (scenario === "highlights") {
          const preview = renderToStaticMarkup(createElement(HomePage, {
            config: {
              ...DEFAULT_HOME,
              hero: { ...DEFAULT_HOME.hero, title: "Una portada editada" },
              sections: ["contact", "hero", "categories", "featured", "purchase"],
              hiddenSections: ["featured"],
              categories: { ...DEFAULT_HOME.categories, hidden: ["INFANTIL"] },
            },
          }));
          assert.match(preview, /Una portada editada/);
          assert.ok(preview.indexOf('id="contacto"') < preview.indexOf('id="hero-title"'));
          assert.doesNotMatch(preview, /id="featured-title"|categoria=INFANTIL/);
        }
      } else {
        assert.match(html, /Estamos preparando el catálogo/);
        assert.match(html, /href="#contacto"/);
        assert.doesNotMatch(html, /class="product-card"|\/products\/ALE-/);
      }
    } finally {
      await server?.close();
      await rm(cacheDir, { recursive: true, force: true });
    }
  });
}

test("PORTADA keeps six Sheet slots distinct, eligible and changes each slot when possible", async () => {
  const { rotationFromColumns, pickHomeRotation } = await import("../src/data/home-rotation.js");
  const groups = ["Perfume Principal", ...Array.from({ length: 5 }, (_, index) => `Destacado ${index + 1}`)];
  const products = Array.from({ length: 12 }, (_, i) => ({ id: `ALE-${String(i + 100).padStart(4, "0")}`, publish: true }));
  const ids = ["ID", ...products.map((p) => p.id), "ALE-9998", "ALE-9999", products[0].id];
  const publish = ["PUBLICAR", ...products.map(() => "SÍ"), "SÍ", "SÍ", "NO"];
  const roles = ["PORTADA", ...groups, "Principal", "DEST-1", "DEST-2", "DEST-3", "DEST-4", "DEST-5", "Principal", "DEST-5", "DEST-1"];
  const pools = rotationFromColumns(ids, publish, roles, [...products, { id: "ALE-9998", publish: false }]);
  assert.deepEqual(pools, groups.map((_, i) => [products[i].id, products[i + 6].id]));
  const one = pickHomeRotation(pools, products, [], () => 0);
  const two = pickHomeRotation(pools, products, [one.hero, ...one.featured].map((p) => p.id), () => 0);
  assert.deepEqual([one.hero, ...one.featured], products.slice(0, 6));
  assert.deepEqual([two.hero, ...two.featured], products.slice(6));
  assert.equal(new Set([two.hero, ...two.featured].map(p => p.id)).size, 6);
  const singleton = pools.map(([id]) => [id]);
  assert.deepEqual(pickHomeRotation(singleton, products, [one.hero, ...one.featured].map(p => p.id), () => 0), one);
  assert.equal(pickHomeRotation(pools, products.filter(p => !pools[3].includes(p.id)), []), null);
  assert.equal(rotationFromColumns(ids, publish, roles.map(x => /^Destacado 5$|^DEST-5$/.test(x) ? "" : x), products), null);
  assert.throws(() => rotationFromColumns(ids, publish, ["PRIORIDAD_WEB", ...roles.slice(1)], products));
  assert.throws(() => rotationFromColumns(ids, publish.map((x, i) => i === publish.length - 1 ? "SÍ" : x), roles, products), /repetido/);
});
