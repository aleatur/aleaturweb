const adminHost = "admin.aleaturperfumes.com.ar";
const adminUrl = `https://${adminHost}/admin`;
const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const privatePath = /^\/admin(?:\/|\.html$|$)/;
const apiPath = /^\/api\/admin(?:\/|\.js$|$)/;
const allowedAdminPath = /^\/(?:admin(?:\/preview)?\/?|api\/admin(?:\/callback)?\/?)$/;
const assetPath = /^\/assets\/[^/]+\.(?:js|css|svg|woff2?|ttf)$/;
const productImagePath = /^\/products\/(?:gallery\/|responsive\/)?ALE-\d{4}(?:-\d+)?\.(?:avif|webp)$/;
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

function notFound() {
  return new Response("Página no encontrada.", {
    status: 404,
    headers: { ...privateHeaders, "Content-Type": "text/plain; charset=utf-8" },
  });
}

export default function middleware(request) {
  const url = new URL(request.url);
  if (localHosts.has(url.hostname)) return;
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { return notFound(); }

  if (url.hostname !== adminHost) {
    if (apiPath.test(pathname)) return notFound();
    if (privatePath.test(pathname)) {
      if (!["GET", "HEAD"].includes(request.method)) return notFound();
      return new Response(null, {
        status: 307,
        headers: { ...privateHeaders, Location: adminUrl },
      });
    }
    return;
  }
  if (pathname === "/" || pathname === "/index.html" || pathname === "/admin.html") {
    if (!["GET", "HEAD"].includes(request.method)) return notFound();
    return new Response(null, {
      status: 307,
      headers: { ...privateHeaders, Location: adminUrl },
    });
  }
  if (pathname === "/robots.txt") {
    return new Response("User-agent: *\nDisallow: /\n", {
      headers: { ...privateHeaders, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  if (!allowedAdminPath.test(pathname) && !assetPath.test(pathname) && !productImagePath.test(pathname)) return notFound();
}
