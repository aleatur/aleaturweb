import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { products } from "../src/data/products.js";
import { pageMetadata } from "../src/data/page-metadata.js";

const output = fileURLToPath(new URL("../dist/client/", import.meta.url));
const template = await readFile(path.join(output, "index.html"), "utf8");
const origin = "https://aleatur.vercel.app";
const contentHash = async (file) => createHash("sha256").update(await readFile(new URL(file, import.meta.url))).digest("hex");
const catalogHash = await contentHash("../src/data/catalog.generated.json");
const homeHash = await contentHash("../src/data/home.generated.json");
const escape = (value) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

async function page(file, { route, title, description, origin: pageOrigin = origin, image, noindex = false, productName }, content) {
  const canonical = `${pageOrigin}${route}`;
  const tags = [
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
    ? '<p>Activá JavaScript para ingresar al panel.</p><a href="https://www.aleaturperfumes.com.ar/">Volver a la tienda</a>'
    : `<p>Activá JavaScript para buscar y guardar productos.</p><a href="/catalogo">Ver catálogo</a>${route === "/" ? '<p><a href="/aleatur-admin">Aleatur Admin</a> · <a href="/privacidad">Política de privacidad</a></p>' : ""}`;
  const visibleHeading = productName && title.startsWith(productName)
    ? `<span class="product-display-name">${escape(productName)}</span>${escape(title.slice(productName.length))}`
    : escape(title);
  const html = template.replace(/<title>.*?<\/title>/, `<title>${escape(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/, `<meta name="description" content="${escape(description)}" />`)
    .replace("</head>", `    ${tags}\n  </head>`)
    .replace('<div id="root"></div>', content
      ? `<div id="root"><main id="contenido" tabindex="-1">${content}</main></div>`
      : `<div id="root"></div><noscript><h1>${visibleHeading}</h1><p>${escape(description)}</p>${fallback}</noscript>`);
  await writeFile(path.join(output, file), html, "utf8");
}

await mkdir(path.join(output, "producto"), { recursive: true });
await page("index.html", pageMetadata("/"));
await page("admin.html", pageMetadata("/admin"));
await page("catalogo.html", pageMetadata("/catalogo"));
await page("seleccion.html", pageMetadata("/seleccion"));
await page("404.html", pageMetadata("/404"));
for (const product of products) {
  await page(`producto/${product.id}.html`, { ...pageMetadata(`/producto/${product.id}`, product), productName: product.name });
}
const publicPages = await createServer({
  configFile: false,
  root: fileURLToPath(new URL("../", import.meta.url)),
  appType: "custom",
  esbuild: { jsx: "automatic" },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, watch: null },
});
try {
  const { AdminOverviewPage, PrivacyPage } = await publicPages.ssrLoadModule("/src/pages/AdminInfoPages.jsx");
  for (const [route, Component] of [["/aleatur-admin", AdminOverviewPage], ["/privacidad", PrivacyPage]]) {
    await page(`${route.slice(1)}.html`, pageMetadata(route), renderToStaticMarkup(createElement(Component)));
  }
} finally {
  await publicPages.close();
}
const urls = ["/", "/catalogo", ...products.map((product) => `/producto/${product.id}`)];
const sitemap = (locations) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locations.map((location) => `<url><loc>${location}</loc></url>`).join("")}</urlset>\n`;
await writeFile(path.join(output, "sitemap.xml"), sitemap(urls.map((route) => `${origin}${route}`)));
const informationRoutes = ["/aleatur-admin", "/privacidad"];
await writeFile(path.join(output, "sitemap-info.xml"), sitemap(informationRoutes.map((route) => `${pageMetadata(route).origin}${route}`)));
await writeFile(path.join(output, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\nSitemap: https://www.aleaturperfumes.com.ar/sitemap-info.xml\n`);
console.log(`Prepared metadata for ${products.length} product pages, public routes and sitemap.`);
