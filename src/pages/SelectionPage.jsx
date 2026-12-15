import { ArrowRight, Heart, X } from "@phosphor-icons/react";
import { useSelection } from "../components/SelectionProvider.jsx";
import { ProductImage } from "../components/ProductImage.jsx";
import { products } from "../data/products.js";
import { productDisplayName } from "../data/product-names.js";
import { createSelectionWhatsAppLinks } from "../site.js";

export function SelectionPage() {
  const { ids, toggle } = useSelection();
  const selected = ids.map((id) => products.find((item) => item.id === id)).filter(Boolean);
  const unavailable = ids.filter((id) => !products.some((item) => item.id === id));
  const links = createSelectionWhatsAppLinks(selected);

  return (
    <section className="selection-page shell" aria-labelledby="selection-title">
      <header className="selection-heading">
        <h1 id="selection-title" tabIndex={-1}>Mi selección</h1>
        {ids.length > 0 && <span role="status">{selected.length} {selected.length === 1 ? "producto" : "productos"}</span>}
      </header>

      {ids.length === 0 ? (
        <div className="selection-empty">
          <Heart size={36} weight="light" aria-hidden="true" />
          <h2>¿Qué te gustaría probar?</h2>
          <p>Elegí tus favoritos y consultanos cuando quieras.</p>
          <a className="button button-primary" href="/catalogo">Explorar catálogo<ArrowRight size={18} aria-hidden="true" /></a>
        </div>
      ) : (
        <div className="selection-layout">
          <div>
            <ul className="selection-list" aria-label="Productos elegidos">
              {selected.map((product) => {
                const href = `/producto/${product.id}?desde=%2Fseleccion`;
                const name = productDisplayName(product);
                return (
                  <li className="selection-item" id={`producto-${product.id}`} data-selection-item key={product.id}>
                    <a className="selection-image" href={href} draggable={false} aria-label={`Ver ${name} de ${product.brand}`}><ProductImage product={product} context="selection" /></a>
                    <div className="selection-item-copy"><p>{product.brand}</p><h2 className="product-display-name"><a href={href}>{name}</a></h2></div>
                    <button className="selection-remove" type="button" data-selection-remove aria-label={`Quitar ${name} de mi selección`} onClick={(event) => toggle(product.id, name, event.currentTarget)}><X size={20} aria-hidden="true" /></button>
                  </li>
                );
              })}
            </ul>
            {unavailable.length > 0 && <div className="unavailable-products"><h2>Fuera del catálogo actual</h2>{unavailable.map((id) => <div id={`producto-${id}`} data-selection-item key={id}><span>{id}</span><button className="text-button" type="button" data-selection-remove onClick={(event) => toggle(id, id, event.currentTarget)}>Quitar {id}</button></div>)}</div>}
            <a className="text-link selection-continue" href="/catalogo">Seguir explorando<ArrowRight size={18} aria-hidden="true" /></a>
          </div>
          {selected.length > 0 && (
            <aside className="selection-checkout" aria-label="Consultar selección">
              <h2>Consultar por WhatsApp</h2>
              <p>Preguntanos por el precio y la disponibilidad de tus elegidos.</p>
              {links.length > 1 && <p className="selection-batches">Tu selección se envía en {links.length} mensajes.</p>}
              {links.map((link, index) => <a className="button button-primary" key={link.url} href={link.url} data-whatsapp-surface="seleccion" target="_blank" rel="noreferrer">{links.length > 1 ? `Consultar grupo ${index + 1} (${link.count})` : "Consultar selección"}<ArrowRight size={18} aria-hidden="true" /></a>)}
            </aside>
          )}
        </div>
      )}
    </section>
  );
}
