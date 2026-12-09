import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import test from "node:test";
import { products } from "../src/data/products.js";
import catalog from "../src/data/catalog.generated.json" with { type: "json" };
import { editorialPages, editorialRoutes } from "../src/data/editorial-pages.js";

const read = (file) => readFile(new URL(`../dist/client/${file}`, import.meta.url), "utf8");
const officialOrigin = "https://www.aleaturperfumes.com.ar";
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
    assert.match(body, /<h1 id="product-title" class="product-display-name">[^<]+<\/h1>/);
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
test("public routes have distinct titles and private selection is not indexed", async () => {
  assert.match(await read("catalogo.html"), /<title>Catálogo de perfumes y body splash \| Aleatur<\/title>/);
  assert.match(await read("admin.html"), /Administración \| Aleatur/);
  assert.match(await read("admin.html"), /name="robots" content="noindex/);
  assert.match(await read("admin.html"), /rel="canonical" href="https:\/\/admin\.aleaturperfumes\.com\.ar\/admin"/);
  for (const [page, route, name] of [["index.html", "/", "home"], ["catalogo.html", "/catalogo", "catalog"]]) {
    const source = await readFile(new URL(`../src/data/${name}.generated.json`, import.meta.url));
    const digest = createHash("sha256").update(source).digest("hex");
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

test("uppercase is a display style and the source casing is preserved", async () => {
  const example = products.find((product) => product.name !== product.name.toLocaleUpperCase("es-AR") && /^[A-Za-z0-9 ()]+$/.test(product.name));
  assert.ok(example);
  const html = await read(`producto/${example.id}.html`);
  assert.ok(html.includes(`<h1 id="product-title" class="product-display-name">${example.name}</h1>`));
  assert.ok(html.includes(`<title>${example.name} · `));
  const sheets = [...html.matchAll(/href="(\/assets\/[^"]+\.css)"/g)].map((match) => match[1]);
  const styles = (await Promise.all(sheets.map((file) => read(file.slice(1))))).join("\n");
  assert.match(styles, /\.product-display-name\s*\{\s*text-transform:\s*uppercase\s*;?\s*\}/);
});

test("pilot perfumes and a body splash expose factual content without executing JavaScript", async () => {
  for (const [id, note] of [["ALE-0408", "Bergamota"], ["ALE-0252", "Jengibre"], ["ALE-0267", "Cereza negra"]]) {
    const html = await read(`producto/${id}.html`);
    const body = html.split("</head>")[1];
    assert.ok(body.includes("NOTAS OLFATIVAS"));
    assert.ok(body.includes(note));
    assert.match(body, /Referencia olfativa|REFERENCIA OLFATIVA/);
    assert.match(body, /Volumen/);
  }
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
