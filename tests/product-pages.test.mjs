import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import test from "node:test";
import { products } from "../src/data/products.js";
import { productDisplayName } from "../src/data/product-names.js";
import { confirmedMistNoteGroups, parseNoteGroups } from "../src/data/olfactory-notes.js";
import { getOlfactoryReferenceImage } from "../src/data/olfactory-reference-images.js";
import { getPerfumerPortrait } from "../src/data/perfumer-portraits.js";
import catalog from "../src/data/catalog.generated.json" with { type: "json" };
import { editorialPages, editorialRoutes } from "../src/data/editorial-pages.js";

const read = (file) => readFile(new URL(`../dist/client/${file}`, import.meta.url), "utf8");
const officialOrigin = "https://www.aleaturperfumes.com.ar";
const escapeText = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");
test("storefront scripts expose only the IDs of published products, including their gallery and credits", async () => {
  const files = await readdir(new URL("../dist/client/assets/", import.meta.url));
  const scripts = files.filter((file) => file.endsWith(".js"));
  const source = (await Promise.all(scripts.map((file) => read("assets/" + file)))).join("\n");
  // Match ID keys and values, not format examples inside a validation message.
  const ids = [...source.matchAll(/["'](ALE-\d{4})["']/g)].map((match) => match[1]);
  assert.deepEqual(new Set(ids), new Set(products.map((product) => product.id)));
});

test("all product images and reference links in generated pages resolve in the deployed package", async () => {
  const root = new URL("../dist/client/", import.meta.url);
  const files = new Set((await readdir(root, { recursive: true })).map((file) => file.replaceAll("\\", "/")));
  for (const file of files) {
    if (!file.endsWith(".html")) continue;
    const html = await read(file);
    for (const [image] of html.matchAll(/\/(?:products|references)\/[\w./-]+\.(?:webp|avif|png|jpe?g)/g)) {
      assert.ok(files.has(image.slice(1)), `${file} points to missing image ${image}`);
    }
  }
  for (const { id } of products) {
    for (const format of ["avif", "webp"]) assert.ok(files.has(`products/${id}.${format}`), id);
  }
});

test("every published product has a shareable static page and sitemap entry", async () => {
  const sitemap = await read("sitemap.xml");
  for (const product of products) {
    const html = await read(`producto/${product.id}.html`);
    const canonical = `${officialOrigin}/producto/${product.id}`;
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}"`));
    assert.ok(html.includes(`<meta property="og:url" content="${canonical}"`));
    assert.ok(html.includes(`<meta property="og:image" content="${officialOrigin}/products/${product.id}.webp"`));
    assert.ok(html.includes('<script type="module"'));
    const body = html.split("</head>")[1];
    assert.match(body, /<main id="contenido"[^>]*><section class="product-detail/);
    const name = productDisplayName(product);
    const photo = body.match(/<picture\b[^>]*>[\s\S]*?(<img\b[^>]*>)/)?.[1] ?? "";
    assert.ok(photo.includes(`src="${product.webp}"`), product.id);
    assert.ok(photo.includes(`alt="${escapeText(name + " de " + product.brand)}"`), product.id);
    assert.match(photo, /srcset="/i, product.id);
    assert.match(photo, /draggable="false"/, product.id);
    assert.ok(body.includes(`<h1 id="product-title" class="product-display-name">${escapeText(name)}</h1>`), product.id);
    assert.ok(html.includes(`<title>${escapeText(name).replaceAll("&#x27;", "'")} · `), product.id);
    const illustration = getPerfumerPortrait(product) ?? getOlfactoryReferenceImage(product);
    assert.equal(body.includes('id="product-reference-title"'), Boolean(illustration), product.id);
    if (illustration) assert.ok(body.includes(`src="${illustration.thumbnail}"`), product.id);
    else assert.equal(body.includes("<dt>Referencia olfativa</dt>"), Boolean(product.olfactoryReference), product.id);
    const groups = product.category === "BODY_MISTS" ? confirmedMistNoteGroups(product.notes) : parseNoteGroups(product.notes);
    assert.equal(body.includes("NOTAS OLFATIVAS"), Boolean(groups?.length), product.id);
    for (const [label, value] of groups ?? []) {
      assert.ok(body.includes(`<dt>${label}</dt>`), product.id);
      assert.ok(body.toLocaleLowerCase("es").includes(escapeText(value).toLocaleLowerCase("es")), product.id);
    }
    assert.match(body, /https:\/\/wa\.me\//);
    for (const [field, label] of [["volume", "Volumen"], ["concentration", "Concentración"], ["audience", "Público"], ["olfactoryFamily", "Familia olfativa"]]) {
      assert.equal(body.includes(`<dt>${label}</dt>`), Boolean(product[field]), product.id + " " + label);
    }
    const descriptionTag = html.match(/<meta name="description"[^>]*>/)?.[0];
    assert.ok(descriptionTag);
    assert.doesNotMatch(descriptionTag, /\bALE-\d{4}\b/i);
    assert.ok(sitemap.includes(`<loc>${canonical}</loc>`));
    assert.ok(!html.includes('content="noindex'));
  }
  assert.equal((sitemap.match(/<loc>/g) ?? []).length, products.length + 3 + editorialRoutes.length);
  assert.ok(!sitemap.includes("/seleccion"));
  assert.ok(!sitemap.includes("/admin"));
  for (const { id } of catalog.filter((item) => !item.publish)) {
    assert.ok(!sitemap.includes(`/producto/${id}<`));
    await assert.rejects(access(new URL(`../dist/client/producto/${id}.html`, import.meta.url)), { code: "ENOENT" });
  }
});

test("Google information pages expose their complete content and canonical URLs before JavaScript", async () => {
  const sitemap = await read("sitemap-info.xml");
  for (const route of ["aleatur-admin", "privacidad"]) {
    const html = await read(`${route}.html`);
    const canonical = `https://www.aleaturperfumes.com.ar/${route}`;
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}"`));
    assert.ok(html.includes(`<meta property="og:url" content="${canonical}"`));
    assert.ok(sitemap.includes(`<loc>${canonical}</loc>`));
    assert.match(html, /<div id="root"><main id="contenido"[^>]*>.+<h1[\s>]/s);
    assert.match(html, /<h2[\s>]/);
    assert.doesNotMatch(html, /href="(?:https:\/\/admin\.aleaturperfumes\.com\.ar\b|\/(?:admin|aleatur-admin)(?:["/#?]))/);
    if (route === "aleatur-admin") {
      assert.match(html, /href="(?:https:\/\/www\.aleaturperfumes\.com\.ar)?\/privacidad(?:#[^"]*)?"/);
    }
    assert.ok(!html.includes('content="noindex'));
  }
  const home = await read("index.html");
  assert.match(home, /<noscript>.*href="\/privacidad".*<\/noscript>/s);
  assert.doesNotMatch(home, /href="\/aleatur-admin"/);
  assert.equal((sitemap.match(/<loc>/g) ?? []).length, 2);
  for (const file of ["sitemap.xml", "sitemap-info.xml"]) {
    const locations = [...(await read(file)).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]).origin);
    assert.deepEqual([...new Set(locations)], [officialOrigin]);
  }
});
test("the homepage identifies the online store and links only to its official accounts", async () => {
  const home = await read("index.html");
  const store = JSON.parse(home.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1]);
  assert.equal(store["@type"], "OnlineStore");
  assert.equal(store.url, officialOrigin + "/");
  assert.deepEqual(store.sameAs, [
    "https://www.instagram.com/aleatur.perfumeria/",
    "https://www.facebook.com/profile.php?id=61597336741636",
  ]);
  for (const account of store.sameAs) assert.ok(home.includes('href="' + account + '"'));
  assert.match(home, /href="\/como-comprar">Perfumería online · Envíos a toda la Argentina/);
  assert.doesNotMatch(home, /sin retiro|facebook\.com\/aleatur\.perfumeria/i);
  assert.ok(!Object.hasOwn(store, "address"));
  const logo = new URL(store.logo);
  assert.equal(logo.origin, officialOrigin);
  await access(new URL("../dist/client" + logo.pathname, import.meta.url));
  assert.doesNotMatch(await read("catalogo.html"), /"@type":"OnlineStore"/);
});

test("public routes have distinct titles and private selection is not indexed", async () => {
  assert.match(await read("catalogo.html"), /<title>Catálogo de perfumes y body splash \| Aleatur<\/title>/);
  assert.match(await read("admin.html"), /Administración \| Aleatur/);
  assert.match(await read("admin.html"), /name="robots" content="noindex/);
  assert.match(await read("admin.html"), /rel="canonical" href="https:\/\/admin\.aleaturperfumes\.com\.ar\/admin"/);
  const marker = JSON.parse(await read("admin-release.json"));
  for (const [page, route, name] of [["index.html", "/", "home"], ["catalogo.html", "/catalogo", "catalog"]]) {
    const source = await readFile(new URL(`../src/data/${name}.generated.json`, import.meta.url), "utf8");
    const digest = createHash("sha256").update(source.replaceAll("\r\n", "\n")).digest("hex");
    assert.equal(marker[name + "Sha256"], digest);
    const html = await read(page);
    assert.ok(html.includes(`<meta name="aleatur-${name}-revision" content="${digest}"`));
    assert.ok(html.includes(`<link rel="canonical" href="${officialOrigin}${route}"`));
    assert.ok(html.includes(`<meta property="og:url" content="${officialOrigin}${route}"`));
  }
  assert.match(await read("seleccion.html"), /name="robots" content="noindex, follow"/);
  assert.match(await read("404.html"), /name="robots" content="noindex, follow"/);
  assert.ok((await read("robots.txt")).includes(`Sitemap: ${officialOrigin}/sitemap.xml\n`));
  assert.match(await read("robots.txt"), /Sitemap: https:\/\/www\.aleaturperfumes\.com\.ar\/sitemap-info.xml/);
});

test("uppercase is a display style even when the published catalog is empty", async () => {
  const html = await read("catalogo.html");
  const sheets = [...html.matchAll(/href="(\/assets\/[^"]+\.css)"/g)].map((match) => match[1]);
  const styles = (await Promise.all(sheets.map((file) => read(file.slice(1))))).join("\n");
  assert.match(styles, /\.product-display-name\s*\{\s*text-transform:\s*uppercase\s*;?\s*\}/);
});

test("editorial URLs have readable content and only link to products matched in the public catalog", async () => {
  const sitemap = await read("sitemap.xml");
  for (const route of editorialRoutes) {
    const html = await read(`${route.slice(1)}.html`);
    const body = html.split("</head>")[1];
    assert.match(body, /<article class="editorial-page/);
    assert.match(body, /<h1>[^<]+<\/h1>/);
    assert.ok(sitemap.includes(`<loc>${officialOrigin}${route}</loc>`));
    assert.ok(html.includes(`<link rel="canonical" href="${officialOrigin}${route}"`));
    const ids = [...body.matchAll(/href="\/producto\/(ALE-\d{4})"/g)].map((match) => match[1]);
    assert.deepEqual(ids, products.filter(editorialPages[route].includes).map(({ id }) => id));
  }
  const home = await read("index.html");
  assert.match(home, /<meta name="google-site-verification" content="[A-Za-z0-9_-]+"/);
  assert.doesNotMatch(await read("admin.html"), /google-site-verification/);
});

test("the retired Hawas comparison is not published or linked and its old URL redirects", async () => {
  const route = "/guia/hawas-kobra-vs-hawas-malibu";
  for (const file of ["sitemap.xml", ...editorialRoutes.map((path) => `${path.slice(1)}.html`)]) {
    assert.ok(!(await read(file)).includes(route));
  }
  await assert.rejects(access(new URL(`../dist/client${route}.html`, import.meta.url)), { code: "ENOENT" });
  const { redirects } = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(redirects.find(({ source }) => source === route), {
    source: route, destination: "/perfumes-arabes", permanent: true,
  });
});

test("the Body splash collection is linked under its new name and the old URL redirects", async () => {
  const route = "/body-splash-victorias-secret";
  const oldRoute = "/brumas-victorias-secret";
  const title = "Body splash Victoria’s Secret";
  const link = `<a href="${route}">${title}</a>`;
  assert.ok((await read("index.html")).includes(link));
  assert.ok((await read("perfumes-arabes.html")).includes(link));
  assert.ok((await read(`${route.slice(1)}.html`)).includes(`<h1>${title}</h1>`));
  assert.doesNotMatch(await read("sitemap.xml"), /brumas-victorias-secret/);
  const oldPage = await read(`${oldRoute.slice(1)}.html`);
  assert.ok(oldPage.includes(`<meta http-equiv="refresh" content="0;url=${route}"`));
  assert.ok(oldPage.includes(`<link rel="canonical" href="${officialOrigin}${route}"`));
  assert.ok(oldPage.includes(link));
  const { redirects } = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(redirects.find(({ source }) => source === oldRoute), {
    source: oldRoute, destination: route, permanent: true,
  });
});

test("the purchase guide is readable without JS, linked, and in the public sitemap", async () => {
  const html = await read("como-comprar.html");
  assert.ok(html.includes(`<link rel="canonical" href="${officialOrigin}/como-comprar"`));
  assert.ok((await read("sitemap.xml")).includes(`<loc>${officialOrigin}/como-comprar</loc>`));
  assert.match(await read("index.html"), /<noscript>.*href="\/como-comprar".*<\/noscript>/s);
  const body = html.split("</head>")[1];
  assert.match(body, /<h1 id="purchase-title">Cómo comprar<\/h1>/);
  assert.match(body, /<section[^>]+id="contacto"[^>]*>.*¿Te ayudamos a elegir\?.*Escribinos por WhatsApp/s);
  assert.match(body, /href="#envios-y-pagos"/);
  assert.match(body, /id="envios-y-pagos"/);
  assert.match(body, /Explorá el catálogo.*Consultanos.*Coordiná tu pedido/s);
  for (const line of ["Enviamos por correo a todo el país", "CABA, La Plata o el conurbano sur", "No ofrecemos retiro en persona", "El pago se realiza al confirmar el pedido", "Revisamos cada caso"]) {
    assert.ok(body.includes(line), line);
  }
  assert.match(body, /href="https:\/\/wa\.me\/[^"]+" data-whatsapp-surface="contacto"/);
  assert.doesNotMatch(body, /[A-Z]{3}-\d{4}|https:\/\/admin\.|\$\s*\d/);
});
