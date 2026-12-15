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
import { useGallerySize } from "../src/data/gallery-sizes.js";
import { DEFAULT_HOME, resolveHomeProducts } from "../src/data/admin-content.js";
import { pickHomeRotation, pickStockHomeRotation, publishedHomeIds, rotationFromColumns, selectLiveHomeProducts, stockFromColumns } from "../src/data/home-rotation.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = Object.keys(gallery).slice(0, 2).map((id, i) => ({
  id, name: `Perfume ${i + 1}`, brand: "Aleatur", image: id, publish: true,
  category: i ? "INFANTIL" : "PERFUMES",
}));

for (const scenario of ["published", "unpublished"]) {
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
                  ...product, publish: published,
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

      assert.doesNotMatch(html, /id="(?:contacto|purchase-title)"/);
      if (published) {
        assert.match(html, /id="hero-title"/);
        assert.match(html, /<p class="hero-intro">Catálogo con 1 perfume<\/p>/);
        assert.match(html, /<a class="button button-primary hero-button" href="\/catalogo">Explorar catálogo<\/a>/);
        assert.doesNotMatch(html, /Perfumería y cuidado personal|Guardá tus favoritos y consultanos/);
        assert.match(html, /<small>Aleatur<\/small><span class="product-display-name">Perfume 1<\/span>/);
        const cardIds = [...html.matchAll(/class="product-card" id="producto-(ALE-\d{4})"/g)].map((match) => match[1]);
        assert.deepEqual(cardIds, [catalog[1].id]);
        const photoLinks = html.match(/<a [^>]+><picture\b/g) ?? [];
        assert.equal(photoLinks.length, 1 + cardIds.length);
        for (const link of photoLinks) {
          assert.match(link, /href="\/producto\/ALE-\d{4}/);
          assert.match(link, /draggable="false"/);
          assert.match(link, /aria-label="Ver /);
        }
        if (cardIds.length) {
          assert.match(html, /<h3 class="product-display-name"><a[^>]+>Perfume 2<\/a><\/h3>/);
          assert.ok(html.indexOf('id="category-title"') < html.indexOf('id="featured-title"'));
          assert.ok(!cardIds.includes(catalog[0].id));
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
          const expected = useGallerySize(edge, image.sizes.at(-1)[0]);
          assert.equal(thumbnail.includes(`/gallery/${product.image}-${edge}.avif ${width}w`), expected);
          assert.equal(thumbnail.includes(`/gallery/${product.image}-${edge}.webp ${width}w`), expected);
        }
        assert.match(thumbnail, /loading="lazy"/);
        assert.match(thumbnail, /sizes="auto, \(max-width: 820px\)/);
        assert.ok(thumbnail.includes(`width="${image.width}" height="${image.height}"`));
        assert.match(thumbnail, /src="\/products\/ALE-0001.webp"/);
        const missingVariants = renderToStaticMarkup(createElement(ProductImage, { product: { ...product, image: "ALE-9999" } }));
        assert.doesNotMatch(missingVariants, /responsive\/ALE-9999/);
        assert.match(missingVariants, /\/products\/ALE-9999\.avif 800w/);
        for (const context of ["detail", "zoom"]) {
          for (const imageId of [product.image, "ALE-9999"]) {
            const photo = renderToStaticMarkup(createElement(ProductImage, { product: { ...product, image: imageId }, context }));
            assert.match(photo, /<img [^>]*draggable="false"/);
            assert.match(photo, /alt="Perfume 1 de Aleatur"/);
          }
        }
        const privatePhoto = renderToStaticMarkup(createElement(ProductImage, { product: { ...product, previewSrc: "/api/admin?action=photo&fileId=private_file_id", previewWidth: 600, previewHeight: 1000 } }));
        assert.match(privatePhoto, /src="\/api\/admin\?action=photo&amp;fileId=private_file_id"/);
        assert.match(privatePhoto, /width="600" height="1000"/);
        assert.doesNotMatch(privatePhoto, /srcSet=/);
        assert.doesNotMatch(privatePhoto, /draggable=/);
        const unsafePhoto = renderToStaticMarkup(createElement(ProductImage, { product: { ...product, previewSrc: "https://example.com/private.png" } }));
        assert.doesNotMatch(unsafePhoto, /example\.com/);
        {
          const preview = renderToStaticMarkup(createElement(HomePage, {
            config: {
              ...DEFAULT_HOME,
              hero: { ...DEFAULT_HOME.hero, title: "Una portada editada", buttonHref: "#contacto" },
              sections: ["contact", "categories", "hero", "featured", "purchase"],
              hiddenSections: ["featured"],
              categories: { ...DEFAULT_HOME.categories, hidden: ["INFANTIL"] },
            },
          }));
          assert.match(preview, /Una portada editada/);
          assert.ok(preview.indexOf('id="category-title"') < preview.indexOf('id="hero-title"'));
          assert.match(preview, /href="\/como-comprar#contacto"/);
          assert.doesNotMatch(preview, /id="(?:featured-title|contacto|purchase-title)"|categoria=INFANTIL/);
          for (const [count, expected] of [
            [266, "Catálogo con más de 260 perfumes"],
            [270, "Catálogo con más de 260 perfumes"],
            [271, "Catálogo con más de 270 perfumes"],
          ]) {
            const withCount = renderToStaticMarkup(createElement(HomePage, {
              catalogCategories: [{ code: "PERFUMES", label: "Perfumes", count }],
            }));
            assert.ok(withCount.includes(`<p class="hero-intro">${expected}</p>`));
          }
          const withoutPerfumes = renderToStaticMarkup(createElement(HomePage, {
            catalogCategories: [{ code: "INFANTIL", label: "Infantil", count: 1 }],
          }));
          assert.doesNotMatch(withoutPerfumes, /class="hero-intro"/);
        }
      } else {
        assert.match(html, /Estamos preparando el catálogo/);
        assert.match(html, /href="\/como-comprar#contacto"/);
        assert.doesNotMatch(html, /class="product-card"|\/products\/ALE-/);
      }
    } finally {
      await server?.close();
      await rm(cacheDir, { recursive: true, force: true });
    }
  });
}

test("PORTADA keeps six legacy Sheet slots distinct, eligible and changes each slot when possible", () => {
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

test("PORTADA draws up to five editorial cards from one DESTACADO pool alongside stock", () => {
  const products = Array.from({ length: 10 }, (_, index) => ({
    id: `ALE-${String(110 + index).padStart(4, "0")}`,
    publish: index !== 9,
  }));
  const [firstPrincipal, secondPrincipal, ...rest] = products;
  const highlights = rest.slice(0, 6);
  const stockOnly = rest[6];
  const workbookIds = ["ID", ...products.map(({ id }) => id)];
  const published = ["PUBLICAR", ...products.map(() => "SÍ")];
  for (const [principalLabel, secondHighlightLabel] of [["PRINCIPAL", "DESTACADO"], ["Perfume Principal", "DEST-4"]]) {
    const roles = ["PORTADA", principalLabel, "PRINCIPAL", "DESTACADO", secondHighlightLabel, ...Array(4).fill("DESTACADO"), "", "DESTACADO"];
    const pools = rotationFromColumns(workbookIds, published, roles, products);
    assert.deepEqual(pools, [[firstPrincipal.id, secondPrincipal.id], highlights.map(({ id }) => id)]);
    const first = pickHomeRotation(pools, products, [], () => 0);
    const last = pickHomeRotation(pools, products, [], () => 0.99);
    assert.equal(first.hero.id, firstPrincipal.id);
    assert.equal(last.hero.id, secondPrincipal.id);
    assert.deepEqual(first.featured, highlights.slice(0, 5));
    assert.deepEqual(last.featured, highlights.slice(1).reverse());
    const withStock = pickStockHomeRotation([stockOnly.id, highlights[0].id], pools, products, [], () => 0);
    const compact = [withStock.hero, ...withStock.featured.filter((_, index) => index !== withStock.wideOnlyFeaturedIndex)];
    assert.deepEqual(new Set(compact.filter(({ id }) => id === stockOnly.id || id === highlights[0].id)), new Set([stockOnly, highlights[0]]));
    assert.equal(new Set([withStock.hero, ...withStock.featured].map(({ id }) => id)).size, 6);
    assert.ok(withStock.featured.every(({ id }) => [stockOnly, ...highlights].some((product) => product.id === id)));
  }
});

test("Movimientos stock joins published Web and catalog rows by ID and that exact state", () => {
  const publicId = "ALE-0552";
  const hiddenInWeb = "ALE-0153";
  const hiddenInCatalog = "ALE-0001";
  const missing = "ALE-9999";
  const noStock = "ALE-0004";
  const ids = ["ID", publicId, hiddenInWeb, hiddenInCatalog, missing, noStock];
  const eligible = publishedHomeIds(ids, ["PUBLICAR", "SÍ", "NO", "SÍ", "SÍ", "SÍ"], [
    { id: publicId, publish: true }, { id: hiddenInWeb, publish: true },
    { id: hiddenInCatalog, publish: false }, { id: noStock, publish: true },
  ]);
  const codes = ["CÓDIGO", " ale-0552 ", publicId, publicId, hiddenInWeb, hiddenInCatalog, missing, noStock, ""];
  const states = ["ESTADO", " stock ", "STOCK", "VENDIDO", "STOCK", "STOCK", "STOCK", "SIN STOCK", "STOCK"];
  assert.deepEqual(stockFromColumns(codes, states, eligible), [publicId]);
  assert.deepEqual(stockFromColumns(codes, states.map((state, index) => index === 1 || index === 2 ? "VENDIDO" : state), eligible), []);
  assert.throws(() => stockFromColumns(codes, ["OTRA COLUMNA"], eligible), /Movimientos/);
});

test("The principal and compact cards maximize stock within one distinct, shuffled selection", () => {
  const products = Array.from({ length: 14 }, (_, index) => ({
    id: `ALE-${String(100 + index).padStart(4, "0")}`,
    publish: true,
    image: `ALE-${String(100 + index).padStart(4, "0")}`,
  }));
  const stock = products.slice(6).map(({ id }) => id);
  const editorial = products.slice(0, 6).map(({ id }) => [id]);
  for (const count of [0, 1, 2, 5, 6, 8]) {
    const requested = stock.slice(0, count);
    const selection = pickStockHomeRotation(requested, editorial, products, [], () => 0);
    if (!count) {
      assert.equal(selection, null);
      continue;
    }
    const { hero, featured, wideOnlyFeaturedIndex } = selection;
    assert.ok(requested.includes(hero.id));
    const fullIds = [hero, ...featured].map(({ id }) => id);
    assert.equal(fullIds.length, 6);
    assert.equal(new Set(fullIds).size, 6);
    assert.equal(fullIds.filter((id) => requested.includes(id)).length, Math.min(count, 6));
    const compact = [hero, ...featured.filter((_, index) => index !== wideOnlyFeaturedIndex)];
    assert.equal(compact.length, 5);
    assert.equal(compact.filter(({ id }) => requested.includes(id)).length, Math.min(count, 5));
  }
  const first = pickStockHomeRotation(stock, null, products, [], () => 0);
  const second = pickStockHomeRotation(stock, null, products, [], () => 0.99);
  assert.notEqual(first.hero.id, second.hero.id);
  assert.notDeepEqual(
    [first.hero, ...first.featured].map(({ id }) => id).sort(),
    [second.hero, ...second.featured].map(({ id }) => id).sort(),
  );
  const fallback = pickStockHomeRotation([stock[0], stock[0], "ALE-9999"], null, products, [], () => 0);
  assert.equal(fallback.hero.id, stock[0]);
  assert.equal(fallback.featured.length, 5);
  assert.deepEqual(fallback.featured.map(({ id }) => id).sort(), products.slice(0, 5).map(({ id }) => id));
});

test("the fixed fallback ignores old priority and skips hidden products, missing photos and duplicates", () => {
  const products = Array.from({ length: 10 }, (_, index) => {
    const id = `ALE-${String(100 + index).padStart(4, "0")}`;
    return {
      id, image: index === 1 ? "" : id, publish: index !== 2,
      category: index === 0 ? "BODY_MISTS" : "PERFUMES",
      priority: 10 - index,
    };
  });
  const selected = resolveHomeProducts([products[0], ...products.slice().reverse()]);
  assert.equal(selected.hero.id, products[3].id);
  assert.deepEqual(selected.featured.map(({ id }) => id), [0, 4, 5, 6, 7].map((i) => products[i].id));
  assert.deepEqual(resolveHomeProducts(products), selected);
  assert.deepEqual(resolveHomeProducts(products.slice(0, 3)), { hero: products[0], featured: [] });
  assert.deepEqual(resolveHomeProducts(products.slice(1, 3)), { hero: undefined, featured: [] });
});

test("a partial PORTADA is filled by distinct fallback products after excluding editorial principals", () => {
  const products = Array.from({ length: 9 }, (_, index) => {
    const id = `ALE-${String(100 + index).padStart(4, "0")}`;
    return { id, image: id, publish: true, category: "PERFUMES" };
  });
  const [first, second, third, , , , , stock, highlight] = products;
  const pools = [[first.id, second.id, third.id], [highlight.id]];
  const selection = pickStockHomeRotation([stock.id], pools, products, [], () => 0);
  assert.equal(selection.hero.id, stock.id);
  assert.deepEqual(selection.featured.map(({ id }) => id).sort(), [...products.slice(3, 7), highlight].map(({ id }) => id));
});

test("live fallback obeys immediate visibility even with no editorial or stock pools", () => {
  const products = catalog.map((product) => ({ ...product }));
  const [removed, remaining] = products;
  assert.equal(resolveHomeProducts(products).hero.id, removed.id);
  const liveOnly = selectLiveHomeProducts({ pools: null, stockIds: [], eligibleIds: [remaining.id] }, products);
  assert.equal(liveOnly.hero.id, remaining.id);
  assert.deepEqual(liveOnly.featured, []);
  const empty = selectLiveHomeProducts({ eligibleIds: [] }, products);
  assert.deepEqual(empty, { hero: undefined, featured: [], wideOnlyFeaturedIndex: 4 });
  assert.equal(selectLiveHomeProducts({}, products), null);
});
