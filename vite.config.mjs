import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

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
  plugins: [react(), { name: "admin-api", configureServer: adminApi, configurePreviewServer: adminApi }],
});
