import catalog from "./catalog.generated.json" with { type: "json" };
import { withoutCatalogPresentation } from "./catalog-fields.js";

const categoryDefinitions = [
  { code: "PERFUMES", label: "Perfumes", description: "Fragancias árabes y propuestas para todos los estilos." },
  { code: "BODY_MISTS", label: "Body splash", description: "Body splash livianos para usar todos los días." },
  { code: "INFANTIL", label: "Infantil", description: "Una selección divertida pensada para los más chicos." },
  { code: "CUIDADO_CAPILAR", label: "Cuidado capilar", description: "Productos para completar la rutina del cabello." },
  { code: "GIFT SET", label: "Sets de regalo", description: "Conjuntos para regalar." },
];

function getProductImageSources(imageKey) {
  return { avif: `/products/${imageKey}.avif`, webp: `/products/${imageKey}.webp` };
}

const sortByBrandAndName = (left, right) => (
  left.brand.localeCompare(right.brand, "es", { sensitivity: "base" })
  || left.name.localeCompare(right.name, "es", { sensitivity: "base" })
);

export const storefrontProducts = (rows) => rows
  .filter((product) => product.publish)
  .map(withoutCatalogPresentation)
  .map((product) => {
    // The master keeps the names used by Movimientos; the storefront already shows the brand separately.
    const name = /^tubbees$/i.test(product.brand)
      ? product.name.replace(/^tubbees\s+(?=\S)/i, "")
      : product.name;
    return {
      ...product,
      name,
      ...getProductImageSources(product.image),
      searchText: normalizeForSearch(`${product.brand} ${name}`),
    };
  })
  .sort(sortByBrandAndName);

export const products = storefrontProducts(catalog);

export const categories = categoryDefinitions.map((category) => ({
  ...category,
  count: products.filter((product) => product.category === category.code).length,
})).filter((category) => category.count > 0);

export function normalizeForSearch(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es").trim();
}
