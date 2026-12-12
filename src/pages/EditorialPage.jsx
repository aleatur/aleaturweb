import { products } from "../data/products.js";
import { productDisplayName } from "../data/product-names.js";
import { getEditorialPage } from "../data/editorial-pages.js";
import { whatsappUrl } from "../site.js";

export function EditorialPage({ route }) {
  const page = getEditorialPage(route);
  if (!page) return null;
  const listed = products.filter(page.includes);
  return (
    <article className="editorial-page shell section">
      <nav className="editorial-nav" aria-label="Ubicación"><a href="/">Inicio</a> / <a href="/catalogo">Catálogo</a></nav>
      <h1>{page.heading}</h1>
      <p>{page.intro}</p>
      <section aria-labelledby="editorial-products">
        <h2 id="editorial-products">Fragancias del catálogo</h2>
        {!listed.length && <p>No hay fichas publicadas en esta selección por el momento.</p>}
        {listed.length > 0 && (
          <ul className="editorial-list">
            {listed.map((product) => (
              <li key={product.id}>
                <a className="editorial-product" href={`/producto/${product.id}`}>
                  <span className="product-display-name">{productDisplayName(product)}</span> <span>{product.brand}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="editorial-nav"><a href={page.related}>{getEditorialPage(page.related).heading}</a> · <a href="/catalogo">Ver el catálogo completo</a></p>
      <a className="button button-primary" href={whatsappUrl} data-whatsapp-surface="coleccion" target="_blank" rel="noreferrer">Consultar por WhatsApp</a>
    </article>
  );
}
