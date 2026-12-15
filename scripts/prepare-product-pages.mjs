import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { deploymentMarker } from "./lib/deployment-revision.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { products } from "../src/data/products.js";
import { pageMetadata } from "../src/data/page-metadata.js";
import { bodySplashRoute, editorialPages, editorialRoutes } from "../src/data/editorial-pages.js";
import { facebookPageUrl, instagramUrl, storefrontSummary, storeLogoPath, storeOrigin } from "../src/site.js";

const output = fileURLToPath(new URL("../dist/client/", import.meta.url));
const template = await readFile(path.join(output, "index.html"), "utf8");
const marker = await deploymentMarker(fileURLToPath(new URL("../", import.meta.url)));
const { catalogSha256: catalogHash, homeSha256: homeHash } = marker;
await writeFile(path.join(output, "admin-release.json"), JSON.stringify(marker, null, 2) + "\n");
const escape = (value) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const onlineStore = {
  "@context": "https://schema.org",
  "@type": "OnlineStore",
  "@id": storeOrigin + "/#online-store",
  name: "Aleatur Perfumes",
  url: storeOrigin + "/",
  logo: storeOrigin + storeLogoPath,
  sameAs: [instagramUrl, facebookPageUrl],
};
const editorialLinks = editorialRoutes.map((route) => `<a href="${route}">${escape(editorialPages[route].heading)}</a>`).join(" · ");

async function page(file, { route, title, description, origin: pageOrigin, image, noindex = false }, content) {
  const canonical = `${pageOrigin}${route}`;
  const tags = [
    ...(route === "/" ? ['<script type="application/ld+json">' + JSON.stringify(onlineStore).replaceAll("<", "\\u003c") + "</script>"] : []),
    ...(route === "/" ? ['<meta name="google-site-verification" content="YLf_tkVVsGsx9e2WfAsliSVGgCj6kjyzLwLc7RhbO2o" />'] : []),
    ...(route === "/" ? [`<meta name="aleatur-home-revision" content="${homeHash}" />`] : []),
    ...(route === "/catalogo" ? [`<meta name="aleatur-catalog-revision" content="${catalogHash}" />`] : []),
    `<link rel="canonical" href="${canonical}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Aleatur" />`,
    `<meta property="og:locale" content="es_AR" />`,
    `<meta property="og:title" content="${escape(title)}" />`,
    `<meta property="og:description" content="${escape(description)}" />`,
    `<meta property="og:url" content="${canonical}" />`,
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}" />`,
    ...(image ? [`<meta property="og:image" content="${pageOrigin}${image}" />`, `<meta property="og:image:alt" content="${escape(title)}" />`] : []),
    ...(noindex ? ['<meta name="robots" content="noindex, follow" />'] : []),
  ].join("\n    ");
  const fallback = route === "/admin"
    ? `<p>Activá JavaScript para ingresar al panel.</p><a href="${storeOrigin}/">Volver a la tienda</a>`
    : `<p>Activá JavaScript para buscar y guardar productos.</p><a href="/catalogo">Ver catálogo</a>${route === "/" ? `<p><a href="/como-comprar">${escape(storefrontSummary)}: cómo comprar</a> · <a href="/privacidad">Política de privacidad</a></p><p>${editorialLinks}</p><p><a href="${escape(instagramUrl)}">Aleatur en Instagram</a> · <a href="${escape(facebookPageUrl)}">Página oficial de Aleatur en Facebook</a></p>` : ""}`;
  const html = template.replace(/<title>.*?<\/title>/, `<title>${escape(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/, `<meta name="description" content="${escape(description)}" />`)
    .replace("</head>", `    ${tags}\n  </head>`)
    .replace('<div id="root"></div>', content
      ? `<div id="root"><main id="contenido" tabindex="-1">${content}</main></div>`
      : `<div id="root"></div><noscript><h1>${escape(title)}</h1><p>${escape(description)}</p>${fallback}</noscript>`);
  await writeFile(path.join(output, file), html, "utf8");
}

await mkdir(path.join(output, "producto"), { recursive: true });
await page("index.html", pageMetadata("/"));
await page("admin.html", pageMetadata("/admin"));
await page("catalogo.html", pageMetadata("/catalogo"));
await page("seleccion.html", pageMetadata("/seleccion"));
await page("404.html", pageMetadata("/404"));
const publicPages = await createServer({
  configFile: false,
  root: fileURLToPath(new URL("../", import.meta.url)),
  appType: "custom",
  esbuild: { jsx: "automatic" },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, watch: null },
});
try {
  const { ProductPage } = await publicPages.ssrLoadModule("/src/pages/ProductPage.jsx");
  for (const product of products) {
    await page(`producto/${product.id}.html`, pageMetadata(`/producto/${product.id}`, product),
      renderToStaticMarkup(createElement(ProductPage, { id: product.id, staticPage: true })));
  }
  const { EditorialPage } = await publicPages.ssrLoadModule("/src/pages/EditorialPage.jsx");
  for (const route of editorialRoutes) {
    await page(`${route.slice(1)}.html`, pageMetadata(route),
      renderToStaticMarkup(createElement(EditorialPage, { route })));
  }
  const { PurchaseGuidePage } = await publicPages.ssrLoadModule("/src/pages/PurchaseGuidePage.jsx");
  await page("como-comprar.html", pageMetadata("/como-comprar"), renderToStaticMarkup(createElement(PurchaseGuidePage)));
  const { AdminOverviewPage, PrivacyPage } = await publicPages.ssrLoadModule("/src/pages/AdminInfoPages.jsx");
  for (const [route, Component] of [["/aleatur-admin", AdminOverviewPage], ["/privacidad", PrivacyPage]]) {
    await page(`${route.slice(1)}.html`, pageMetadata(route), renderToStaticMarkup(createElement(Component)));
  }
} finally {
  await publicPages.close();
}
// Vercel redirects the old URL at the server. Keep it usable on static hosts too.
await writeFile(path.join(output, "brumas-victorias-secret.html"), `<!doctype html>
<html lang="es-AR">
  <head>
    <meta charset="UTF-8" />
    <title>${escape(editorialPages[bodySplashRoute].title)}</title>
    <link rel="canonical" href="${storeOrigin}${bodySplashRoute}" />
    <meta http-equiv="refresh" content="0;url=${bodySplashRoute}" />
  </head>
  <body><a href="${bodySplashRoute}">${escape(editorialPages[bodySplashRoute].heading)}</a></body>
</html>
`, "utf8");
const urls = ["/", "/catalogo", "/como-comprar", ...editorialRoutes, ...products.map((product) => `/producto/${product.id}`)];
const sitemap = (locations) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locations.map((location) => `<url><loc>${location}</loc></url>`).join("")}</urlset>\n`;
await writeFile(path.join(output, "sitemap.xml"), sitemap(urls.map((route) => `${storeOrigin}${route}`)));
const informationRoutes = ["/aleatur-admin", "/privacidad"];
await writeFile(path.join(output, "sitemap-info.xml"), sitemap(informationRoutes.map((route) => `${pageMetadata(route).origin}${route}`)));
await writeFile(path.join(output, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${storeOrigin}/sitemap.xml\nSitemap: ${storeOrigin}/sitemap-info.xml\n`);
console.log(`Prepared metadata for ${products.length} product pages, public routes and sitemap.`);
