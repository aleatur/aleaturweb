import { Heart, WhatsappLogo } from "@phosphor-icons/react";
import { createWhatsAppUrl } from "../site.js";
import { ProductImage } from "./ProductImage.jsx";
import { SaveButton } from "./SaveButton.jsx";
import { rememberCatalog } from "../data/catalog-query.js";
import { getPerfumerPortrait } from "../data/perfumer-portraits.js";

export function ProductCard({ product, returnUrl = "/catalogo", imageContext = "catalog", priority = false, preview, showReference = false, className }) {
  const href = `/producto/${product.id}?desde=${encodeURIComponent(returnUrl)}`;
  const reference = showReference ? product.olfactoryReference?.trim() : "";
  const portrait = reference ? getPerfumerPortrait(product) : null;
  return (
    <article className={className ? `product-card ${className}` : "product-card"} id={preview ? undefined : `producto-${product.id}`}>
      {preview ? <div className="product-image">{preview.image}</div> : <a className="product-image" href={href} aria-label={`Ver ${product.name} de ${product.brand}`} onClick={() => rememberCatalog(product.id)}>
        <ProductImage product={product} context={imageContext} priority={priority} />
      </a>}
      <div className="product-meta">
        <p>{product.brand}</p>
        <h3 className="product-display-name">{preview ? <span className="product-title-preview">{product.name}</span> : <a href={href} onClick={() => rememberCatalog(product.id)}>{product.name}</a>}</h3>
        {reference && <p className="product-reference-match">{portrait?.label ?? "Referencia olfativa"}: {portrait?.name ?? reference}</p>}
      </div>
      {preview ? <div className="product-card-actions" aria-hidden="true">
        <span className="product-action"><WhatsappLogo size={18} /> Consultar</span>
        <span className="save-product save-product-compact"><Heart size={20} /></span>
      </div> : <div className="product-card-actions">
        <a
          className="product-action"
          href={createWhatsAppUrl(product)}
          data-whatsapp-surface={imageContext === "featured" ? "portada" : "catalogo"}
          target="_blank"
          rel="noreferrer"
          aria-label={`Consultar por ${product.name} de ${product.brand}`}
        >
          <WhatsappLogo size={18} aria-hidden="true" />
          Consultar
        </a>
        <SaveButton product={product} compact />
      </div>}
    </article>
  );
}
