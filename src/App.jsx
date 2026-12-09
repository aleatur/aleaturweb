import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useWhatsAppMeasurement } from "./components/WhatsAppMeasurement.jsx";
import { Footer } from "./components/layout/Footer.jsx";
import { Header } from "./components/layout/Header.jsx";
import { CatalogPage } from "./pages/CatalogPage.jsx";
import { RotatingHomePage } from "./pages/RotatingHomePage.jsx";
import { AdminOverviewPage, PrivacyPage } from "./pages/AdminInfoPages.jsx";
import { NotFoundPage } from "./pages/NotFoundPage.jsx";
import { EditorialPage } from "./pages/EditorialPage.jsx";
import { getEditorialPage } from "./data/editorial-pages.js";
import { PurchaseGuidePage } from "./pages/PurchaseGuidePage.jsx";
import { ProductPage } from "./pages/ProductPage.jsx";
import { SelectionPage } from "./pages/SelectionPage.jsx";
import { SelectionProvider, useSelection } from "./components/SelectionProvider.jsx";
import { products } from "./data/products.js";
import { rememberSelection, SELECTION_KEY } from "./data/selection.js";
import { pageMetadata } from "./data/page-metadata.js";
import { adminOrigin } from "./site.js";

const AdminPage = lazy(() => import("./admin/AdminPage.jsx"));

function getCurrentPath() {
  const path = window.location.pathname.replace(/\/+$/, "");
  return path || "/";
}

function isHomeSection(url) {
  return /^\/+$/u.test(url.pathname) && (url.hash === "#como-comprar" || url.hash === "#contacto");
}

function scrollToSection(anchor, { smooth = false, fromAnotherPage = false } = {}) {
  const animated = smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (animated && fromAnotherPage) window.scrollTo({ top: 0, behavior: "instant" });
  anchor.tabIndex = -1;
  anchor.focus({ preventScroll: true });
  anchor.scrollIntoView({ behavior: animated ? "smooth" : "instant", block: "start" });
}

function Site() {
  const [route, setRoute] = useState(() => location.href);
  const positions = useRef(new Map());
  const pendingPosition = useRef(null);
  const { ids, persistent, notifyNavigationBlocked } = useSelection();
  const measurement = useWhatsAppMeasurement();
  // Keep this document alive after recovery so Back cannot revive an older fallback list.
  const inMemoryNavigation = useRef(false);
  if (!persistent) inMemoryNavigation.current = true;
  const currentPath = getCurrentPath();
  const productId = /^\/producto\/(ALE-\d{4})$/.exec(currentPath)?.[1];
  const product = products.find((item) => item.id === productId);
  useEffect(() => {
    const restore = () => {
      if (inMemoryNavigation.current) rememberSelection(ids, persistent, window);
      pendingPosition.current ??= history.state?.aleaturPosition
        ?? (isHomeSection(new URL(location.href)) ? { hash: location.hash } : positions.current.get(location.pathname + location.search));
      setRoute(location.href);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [ids, persistent]);
  useEffect(() => {
    const navigate = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest("a[href]");
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin) return;
      const editorialPage = getEditorialPage(url.pathname.replace(/\/$/, ""));
      if (!editorialPage && !/^\/(?:catalogo|seleccion|aleatur-admin|privacidad|como-comprar|producto\/ALE-\d{4})?\/?$/.test(url.pathname)) return;
      const homeSection = isHomeSection(url);
      if (!homeSection && !inMemoryNavigation.current) return;
      if (!homeSection && url.pathname === location.pathname && url.search === location.search && url.hash) return;
      if (url.href === location.href) {
        if (homeSection) {
          const anchor = document.getElementById(url.hash.slice(1));
          if (!anchor) return;
          requestAnimationFrame(() => scrollToSection(anchor, { smooth: true }));
        }
        event.preventDefault();
        return;
      }

      const wasOnHome = getCurrentPath() === "/";
      const position = { y: scrollY, productId: link.closest("[id^='producto-']")?.id };
      positions.current.set(location.pathname + location.search, position);
      const nextPosition = homeSection
        ? { hash: url.hash }
        : positions.current.get(url.pathname + url.search) ?? { y: 0 };
      try {
        history.replaceState({ ...history.state, aleaturPosition: position }, "");
        history.pushState({ [SELECTION_KEY]: persistent ? undefined : ids, aleaturPosition: nextPosition }, "", url);
      } catch {
        if (inMemoryNavigation.current && ids.length > 0) {
          event.preventDefault();
          notifyNavigationBlocked(link);
        }
        return;
      }
      event.preventDefault();
      pendingPosition.current = {
        ...nextPosition,
        hash: url.hash,
        smooth: homeSection,
        fromAnotherPage: homeSection && !wasOnHome,
      };
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
    document.addEventListener("click", navigate);
    return () => document.removeEventListener("click", navigate);
  }, [ids, persistent, notifyNavigationBlocked]);
  useEffect(() => {
    const position = pendingPosition.current
      ?? (isHomeSection(new URL(location.href)) ? { hash: location.hash } : null);
    pendingPosition.current = null;
    if (!position) return;
    const frame = requestAnimationFrame(() => {
      const anchor = position.hash && document.getElementById(decodeURIComponent(position.hash.slice(1)));
      if (anchor) {
        scrollToSection(anchor, position);
        return;
      }
      const target = document.getElementById(position.productId)?.querySelector("a") ?? document.getElementById("contenido");
      target?.focus({ preventScroll: true });
      window.scrollTo({ top: Number(position.y) || 0, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [route]);
  useEffect(() => {
    const { title, description, route: canonicalPath, origin, image, noindex } = pageMetadata(currentPath, product);
    document.title = title;
    // In-memory navigation must update the document head as a normal page load does.
    const canonical = document.querySelector('link[rel="canonical"]') ?? document.createElement("link");
    canonical.rel = "canonical";
    canonical.href = `${origin}${canonicalPath}`;
    document.head.append(canonical);
    const tags = [
      ["name", "description", description],
      ["property", "og:title", title],
      ["property", "og:description", description],
      ["property", "og:url", canonical.href],
      ["property", "og:image", image && `${origin}${image}`],
      ["property", "og:image:alt", image && title],
      ["name", "twitter:card", image ? "summary_large_image" : "summary"],
      ["name", "robots", noindex ? "noindex, follow" : null],
    ];
    for (const [attribute, key, content] of tags) {
      const tag = document.head.querySelector(`meta[${attribute}="${key}"]`);
      if (!content) tag?.remove();
      else {
        const element = tag ?? document.createElement("meta");
        element.setAttribute(attribute, key);
        element.content = content;
        document.head.append(element);
      }
    }
  }, [currentPath, product]);

  const page = currentPath === "/"
    ? <RotatingHomePage />
    : currentPath === "/catalogo"
      ? <CatalogPage />
      : currentPath === "/seleccion" ? <SelectionPage />
        : currentPath === "/aleatur-admin" ? <AdminOverviewPage />
          : currentPath === "/privacidad" ? <PrivacyPage measurement={measurement} />
            : currentPath === "/como-comprar" ? <PurchaseGuidePage />
            : getEditorialPage(currentPath) ? <EditorialPage route={currentPath} />
            : productId ? <ProductPage key={productId} id={productId} /> : <NotFoundPage />;

  return (
    <>
      <a className="skip-link" href="#contenido">Saltar al contenido</a>
      <Header currentPath={currentPath} />
      <main id="contenido" tabIndex={-1}>{page}</main>
      <Footer />
    </>
  );
}

export function App() {
  if (window.location.hostname === new URL(adminOrigin).hostname || /^\/admin(?:\/|$)/.test(window.location.pathname)) {
    return <SelectionProvider><Suspense fallback={<main className="shell section" role="status">Abriendo administración…</main>}><AdminPage /></Suspense></SelectionProvider>;
  }
  return <SelectionProvider><Site /></SelectionProvider>;
}
