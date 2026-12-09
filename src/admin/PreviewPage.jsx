import { useEffect, useState } from "react";
import { HomePage } from "../pages/HomePage.jsx";
import { PurchaseGuidePage } from "../pages/PurchaseGuidePage.jsx";
import { adminRequest } from "./api.js";

export default function PreviewPage() {
  const [authorized, setAuthorized] = useState(false);
  const [content, setContent] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    document.title = "Vista previa | Aleatur";
    const robots = document.head.querySelector('meta[name="robots"]') ?? document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.append(robots);
    const controller = new AbortController();
    const receive = (event) => {
      if (event.origin !== location.origin || event.source !== parent || event.data?.type !== "aleatur-admin-preview") return;
      setContent(event.data.content);
    };
    window.addEventListener("message", receive);
    adminRequest("session", { signal: controller.signal }).then((session) => {
      if (!session.user) throw new Error("Volvé a ingresar al panel para ver la vista previa.");
      setAuthorized(true);
      parent.postMessage({ type: "aleatur-admin-preview-ready" }, location.origin);
    }).catch((failure) => { if (failure.name !== "AbortError") setError(failure.message); });
    return () => { controller.abort(); window.removeEventListener("message", receive); };
  }, []);
  if (error) return <main className="shell section" role="alert">{error}</main>;
  if (!authorized || !content) return <main className="shell section" role="status">Preparando vista previa…</main>;
  const guide = new URLSearchParams(location.search).get("pagina") === "como-comprar";
  if (!guide && content.error) return <main className="shell section" role="alert">{content.error} Completá el borrador antes de revisar la portada.</main>;
  return (
    <main onClick={(event) => { if (event.target.closest("a:not([href^='#'])")) event.preventDefault(); }}>
      {guide ? <PurchaseGuidePage config={content.config} /> : <HomePage config={content.config} catalogProducts={content.products} catalogCategories={content.categories} />}
    </main>
  );
}
