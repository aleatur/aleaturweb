import { products } from "../data/products.js";
import { getEditorialPage } from "../data/editorial-pages.js";
import { parseNoteGroups } from "../data/olfactory-notes.js";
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
        <h2 id="editorial-products">{page.comparison ? "Las dos fichas, lado a lado" : "Fragancias del catálogo"}</h2>
        {!listed.length && <p>No hay fichas publicadas en esta selección por el momento.</p>}
        {listed.length > 0 && (
          <ul className={page.comparison ? "editorial-comparison" : "editorial-list"}>
            {listed.map((product) => {
              const groups = page.comparison ? parseNoteGroups(product.notes) : null;
              const attrs = [["Concentración", product.concentration], ["Volumen", product.volume],
                ["Familia olfativa", product.olfactoryFamily], ["Referencia olfativa", product.olfactoryReference]]
                .filter(([, value]) => value);
              return <li key={product.id}>
                <a className="editorial-product" href={`/producto/${product.id}`}>
                  {product.name} <span>{product.brand}</span>
                </a>
                {page.comparison && (attrs.length > 0 || groups?.length || product.notes) && (
                  <dl className="product-attributes">
                    {attrs.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                    {(groups?.length ? groups : product.notes ? [["Notas", product.notes]] : [])
                      .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                  </dl>
                )}
              </li>;
            })}
          </ul>
        )}
      </section>
      <p className="editorial-nav"><a href={page.related}>{getEditorialPage(page.related).heading}</a> · <a href="/catalogo">Ver el catálogo completo</a></p>
      <a className="button button-primary" href={whatsappUrl} target="_blank" rel="noreferrer">Consultar por WhatsApp</a>
    </article>
  );
}
