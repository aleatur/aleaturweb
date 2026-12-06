import assert from "node:assert/strict";
import test from "node:test";
import middleware from "../middleware.js";
import admin from "../api/admin.js";

const adminOrigin = "https://admin.aleaturperfumes.com.ar";
const publicOrigins = ["https://www.aleaturperfumes.com.ar", "https://aleaturperfumes.com.ar", "https://aleatur.vercel.app"];

test("the admin host serves only the panel, its API and the assets used by previews", async () => {
  for (const pathname of ["/admin", "/admin/preview", "/api/admin", "/api/admin/callback", "/assets/index-AbCd.js", "/assets/index-AbCd.css", "/assets/manrope-400.woff2", "/products/ALE-0001.webp", "/products/responsive/ALE-0001-320.avif", "/products/gallery/ALE-0001-420.webp"]) {
    assert.equal(middleware(new Request(adminOrigin + pathname)), undefined, pathname);
  }
  for (const pathname of ["/", "/index.html", "/admin.html"]) {
    const response = middleware(new Request(adminOrigin + pathname + "?code=private-code"));
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), adminOrigin + "/admin");
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.match(response.headers.get("referrer-policy"), /no-referrer/);
  }
  for (const pathname of ["/catalogo", "/producto/ALE-0001", "/seleccion", "/aleatur-admin", "/privacidad", "/catalogo.html", "/admin/unknown", "/api/admin/unknown", "/assets/other.html", "/assets/index.js.map", "/sitemap.xml", "/admin-release.json"]) {
    const response = middleware(new Request(adminOrigin + pathname));
    assert.equal(response.status, 404, pathname);
    assert.equal(response.headers.get("location"), null);
    assert.match(response.headers.get("x-robots-tag"), /noindex/);
  }
  const robots = middleware(new Request(adminOrigin + "/robots.txt"));
  assert.equal(await robots.text(), "User-agent: *\nDisallow: /\n");
});

test("storefront hosts redirect old panel entries without carrying callback parameters and reject the API", () => {
  for (const origin of publicOrigins) {
    for (const pathname of ["/", "/catalogo", "/producto/ALE-0001", "/privacidad", "/aleatur-admin", "/admin-release.json"]) {
      assert.equal(middleware(new Request(origin + pathname)), undefined, origin + pathname);
    }
    for (const pathname of ["/admin", "/admin/", "/admin.html", "/admin/preview", "/admin/unknown"]) {
      const request = new Request(origin + pathname + "?code=private-code&state=private-state", { headers: { "x-forwarded-host": "admin.aleaturperfumes.com.ar" } });
      const response = middleware(request);
      assert.equal(response.status, 307, origin + pathname);
      assert.equal(response.headers.get("location"), adminOrigin + "/admin");
    }
    for (const pathname of ["/api/admin", "/api/admin.js", "/api/admin/callback"]) {
      for (const method of ["GET", "POST"]) {
        const response = middleware(new Request(origin + pathname, { method }));
        assert.equal(response.status, 404);
        assert.equal(response.headers.get("location"), null);
      }
    }
    assert.equal(middleware(new Request(origin + "/admin", { method: "POST" })).status, 404);
  }
  assert.equal(middleware(new Request("http://localhost:5173/admin")), undefined);
  assert.equal(middleware(new Request("http://127.0.0.1:5173/api/admin")), undefined);
});

test("the API checks its host before sessions, OAuth callbacks or release workers", async () => {
  const previous = { ADMIN_ORIGIN: process.env.ADMIN_ORIGIN, VERCEL_ENV: process.env.VERCEL_ENV };
  process.env.ADMIN_ORIGIN = adminOrigin;
  process.env.VERCEL_ENV = "production";
  const response = () => ({
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(body) { this.body = body; },
  });
  try {
    for (const host of ["www.aleaturperfumes.com.ar", "aleaturperfumes.com.ar", "aleatur.vercel.app", "admin.aleaturperfumes.com.ar:8443"]) {
      for (const url of ["/api/admin?action=session", "/api/admin?action=photos", "/api/admin?action=login", "/api/admin/callback?code=private-code&state=private-state", "/api/admin?action=job"]) {
        const res = response();
        await admin({ url, method: "GET", headers: { host, "x-forwarded-host": "admin.aleaturperfumes.com.ar" } }, res);
        assert.equal(res.statusCode, 404, host + url);
        assert.equal(res.headers["Location"], undefined);
        assert.equal(res.headers["Set-Cookie"], undefined);
      }
    }
    const session = response();
    await admin({ url: "/api/admin?action=session", method: "GET", headers: { host: "admin.aleaturperfumes.com.ar" } }, session);
    assert.equal(session.statusCode, 200);
    assert.deepEqual(JSON.parse(session.body), { user: null, csrf: null });
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
