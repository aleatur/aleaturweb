import { ArrowLeft, ArrowUpRight, ArrowsOutSimple, ShareNetwork } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { products, categories } from "../data/products.js";
import { productDisplayName } from "../data/product-names.js";
import { getOlfactoryReferenceImage } from "../data/olfactory-reference-images.js";
import { getPerfumerPortrait } from "../data/perfumer-portraits.js";
import { confirmedMistNoteGroups, parseNoteGroups } from "../data/olfactory-notes.js";
import { safeReturnUrl } from "../data/catalog-query.js";
import { ProductImage } from "../components/ProductImage.jsx";
import { SaveButton } from "../components/SaveButton.jsx";
import { createWhatsAppUrl, storeOrigin } from "../site.js";
import { NotFoundPage } from "./NotFoundPage.jsx";
import "../product-detail.css";

function formatNoteList(value) {
  return value.replace(/(^|[,;]\s*|\s+y\s+)(\p{L})/gu,
    (_, separator, initial) => separator + initial.toLocaleUpperCase("es"));
}

export function ProductPage({ id, staticPage = false }) {
  const product = products.find((item) => item.id === id);
  const zoom = useRef(null);
  const imageButton = useRef(null);
  const startedOutsideZoomImage = useRef(false);
  const [shareStatus, setShareStatus] = useState("");
  const [zoomLoaded, setZoomLoaded] = useState(false);
  if (!product) return <NotFoundPage />;
  const name = productDisplayName(product);
  const returnUrl = safeReturnUrl(new URLSearchParams(staticPage ? "" : location.search).get("desde"));
  const category = categories.find((item) => item.code === product.category);
  const noteGroups = product.category === "BODY_MISTS" ? confirmedMistNoteGroups(product.notes) : parseNoteGroups(product.notes);
  const notes = noteGroups?.length ? noteGroups : null;
  const jumpTarget = notes ? "olfactory-notes-title" : product.description ? "product-description-title" : null;
  const portrait = getPerfumerPortrait(product);
  const referenceImage = portrait ? null : getOlfactoryReferenceImage(product);
  const illustratedReference = portrait ?? referenceImage;
  const attributes = [
    ["Concentración", product.concentration],
    ["Volumen", product.volume],
    ["Público", product.audience],
    ["Familia olfativa", product.olfactoryFamily],
    ["Referencia olfativa", illustratedReference ? null : product.olfactoryReference],
    ["Notas", noteGroups ? null : product.notes],
  ].filter(([, value]) => value);
  function jumpToDescription(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = document.getElementById(jumpTarget);
    if (!target) return;
    event.preventDefault();
    const hash = `#${jumpTarget}`;
    if (window.location.hash !== hash) {
      try { window.history.pushState(window.history.state, "", hash); }
      catch { /* The description stays reachable if history access is restricted. */ }
    }
    target.focus({ preventScroll: true });
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduceMotion ? "instant" : "smooth", block: "start" });
  }

  async function share() {
    const url = `${storeOrigin}/producto/${product.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${name} · ${product.brand}`, url });
      } else {
        await navigator.clipboard.writeText(url);
        setShareStatus("Enlace copiado.");
      }
    } catch (error) {
      if (error.name !== "AbortError") setShareStatus(`Podés copiar este enlace: ${url}`);
    }
  }
  return (
    <section className="product-detail shell" aria-labelledby="product-title">
      <a className="back-link" href={returnUrl}>
        <ArrowLeft size={18} aria-hidden="true" />
        Volver {returnUrl.startsWith("/seleccion") ? "a mi selección" : "al catálogo"}
      </a>

      <div className="detail-grid">
        <header className="detail-heading">
          <div className="detail-meta">
            <a className="detail-category" href={`/catalogo?categoria=${product.category}`}>{category?.label}</a>
          </div>
          <p className="detail-brand">{product.brand}</p>
          <h1 id="product-title" className="product-display-name">{name}</h1>
        </header>

        {staticPage ? (
          <div className="detail-image"><ProductImage product={product} context="detail" priority /></div>
        ) : <button
          ref={imageButton}
          className="detail-image"
          type="button"
          onClick={() => { setZoomLoaded(true); zoom.current.showModal(); }}
          aria-label={`Ampliar imagen de ${name}`}
        >
          <ProductImage product={product} context="detail" priority />
          <span><ArrowsOutSimple size={16} aria-hidden="true" />Ampliar imagen</span>
        </button>}

        <div className="detail-copy">
          <div className={jumpTarget ? "detail-consultation detail-consultation-with-jump" : "detail-consultation"}>
            <p>Consultá precio y disponibilidad.</p>
            {jumpTarget && <a className="detail-jump" href={`#${jumpTarget}`} onClick={jumpToDescription}>Ver descripción</a>}
            <a className="button button-primary" href={createWhatsAppUrl(product)} data-whatsapp-surface="ficha" target="_blank" rel="noreferrer">
              Consultar por WhatsApp<ArrowUpRight size={20} aria-hidden="true" />
            </a>
          </div>
          {!staticPage && <div className="detail-actions">
            <SaveButton product={product} />
            <button className="text-button" type="button" onClick={share}>
              <ShareNetwork size={18} aria-hidden="true" />Compartir
            </button>
          </div>}
          <p className="detail-share-status" role="status">{shareStatus}</p>

          {(product.description || attributes.length > 0 || illustratedReference || notes) && (
            <div className="detail-information">
              {product.description && (
                <section className="detail-description" aria-labelledby="product-description-title">
                  <h2 id="product-description-title" className="detail-jump-target" tabIndex={-1}>DESCRIPCIÓN</h2>
                  {product.description.trim().split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                </section>
              )}
              {attributes.length > 0 && (
                <dl className="product-attributes">
                  {attributes.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>
              )}
              {illustratedReference && (
                <section className={portrait?.wide ? "detail-reference detail-reference-wide" : "detail-reference"} aria-labelledby="product-reference-title">
                  <div className="detail-reference-image">
                    <img src={illustratedReference.thumbnail} alt="" width={portrait?.thumbnailWidth ?? 38} height={portrait ? 66 : 70} loading="lazy" decoding="async" />
                  </div>
                  <div>
                    <h2 id="product-reference-title">{portrait?.label ?? "REFERENCIA OLFATIVA"}</h2>
                    <p className="detail-reference-name">{illustratedReference.name}</p>
                    {referenceImage && <>
                      <p className="detail-reference-brand">{referenceImage.brand}</p>
                      <p className="detail-reference-caption">Frasco de referencia</p>
                    </>}
                  </div>
                </section>
              )}
              {notes && (
                <section className="detail-notes" aria-labelledby="olfactory-notes-title">
                  <h2 id="olfactory-notes-title" className="detail-jump-target" tabIndex={-1}>NOTAS OLFATIVAS</h2>
                  <dl className="product-attributes">
                    {notes.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatNoteList(value)}</dd></div>)}
                  </dl>
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      {!staticPage && <dialog
        className="image-dialog"
        ref={zoom}
        onPointerDown={(event) => {
          startedOutsideZoomImage.current = event.isPrimary && event.button === 0 && !event.target.closest?.("img, button");
        }}
        onPointerCancel={() => { startedOutsideZoomImage.current = false; }}
        onClick={(event) => {
          const dismiss = startedOutsideZoomImage.current && !event.target.closest?.("img, button");
          startedOutsideZoomImage.current = false;
          if (dismiss) event.currentTarget.close();
        }}
        onClose={() => {
          startedOutsideZoomImage.current = false;
          imageButton.current?.focus();
        }}
        aria-label={`Imagen ampliada de ${name}`}
      >
        <button className="text-button" type="button" onClick={() => zoom.current.close()}>Cerrar imagen</button>
        {zoomLoaded && <ProductImage product={product} context="zoom" priority />}
      </dialog>}
    </section>
  );
}
