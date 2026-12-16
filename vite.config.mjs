import { defineConfig, normalizePath } from "vite";
import react from "@vitejs/plugin-react";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { getOlfactoryReferenceImage } from "./src/data/olfactory-reference-images.js";
import { getPerfumerPortrait } from "./src/data/perfumer-portraits.js";

function storefrontData() {
  // Keep the full source inventory available to the admin API and image tools.
  const files = new Map();
  return {
    name: "storefront-data",
    enforce: "pre",
    apply: "build",
    config() {
      const manualChunks = (id) => files.has(id) ? "catalog" : undefined;
      return { build: { rollupOptions: { output: { manualChunks } } } };
    },
    async buildStart() {
      const data = (name) => normalizePath(resolve("src/data", name + ".json"));
      const read = async (name) => {
        this.addWatchFile(data(name));
        return JSON.parse(await readFile(data(name), "utf8"));
      };
      const catalog = (await read("catalog.generated")).filter((item) => item.publish);
      const aliases = await read("product-search-aliases");
      const publishedAliases = catalog.filter(({ id }) => aliases[id]).map(({ id }) => [id, aliases[id]]);
      files.set(data("product-search-aliases"), JSON.stringify(Object.fromEntries(publishedAliases)));
      const images = new Set(catalog.map((item) => item.image));
      const gallery = await read("product-gallery");
      const widths = await read("product-image-widths");
      files.set(data("catalog.generated"), JSON.stringify(catalog));
      const publishedGallery = Object.entries(gallery).filter(([id]) => images.has(id));
      files.set(data("product-gallery"), JSON.stringify(Object.fromEntries(publishedGallery)));
      const squareSizes = Object.entries(widths).filter(([id]) => images.has(id) && !gallery[id]);
      files.set(data("product-image-widths"), JSON.stringify(Object.fromEntries(squareSizes)));
      // The approved registries also contain product IDs. Ship just the matches
      // while keeping the same exact-reference check at display time.
      for (const [file, name, lookup] of [
        ["olfactory-reference-images.js", "getOlfactoryReferenceImage", getOlfactoryReferenceImage],
        ["perfumer-portraits.js", "getPerfumerPortrait", getPerfumerPortrait],
      ]) {
        const records = catalog.map((product) => [product.id, lookup(product)]).filter(([, image]) => image);
        files.set(normalizePath(resolve("src/data", file)), [
          'import { reviewedImageLookup } from "./reviewed-image.js";',
          `export const ${name} = reviewedImageLookup(${JSON.stringify(records)});`,
        ].join("\n"));
      }
    },
    load(id) {
      return files.get(id);
    },
  };
}

function adminApi(server) {
  server.middlewares.use((req, res, next) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    if (pathname === "/api/admin" || pathname === "/api/admin/callback") {
      import(pathToFileURL(resolve("api/admin.js")).href)
        .then(({ default: handle }) => handle(req, res))
        .catch(next);
    } else {
      next();
    }
  });
}

export default defineConfig({
  build: {
    outDir: "dist/client",
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: ["terminal.local"],
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [react(), storefrontData(), { name: "admin-api", configureServer: adminApi, configurePreviewServer: adminApi }],
});
