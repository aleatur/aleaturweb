const pages = {
  "/admin": {
    title: "Administración | Aleatur",
    description: "Administración del catálogo y la portada de Aleatur.",
    noindex: true,
  },
  "/": {
    title: "Aleatur | Perfumería y cuidado personal",
    description: "Descubrí perfumes y cuidado personal. Explorá el catálogo, guardá tus elegidos y consultanos por WhatsApp.",
  },
  "/catalogo": {
    title: "Catálogo | Aleatur",
    description: "Buscá por producto, marca o código. Filtrá el catálogo de Aleatur y guardá tu selección.",
  },
  "/seleccion": {
    title: "Mi selección | Aleatur",
    description: "Tus productos guardados en este navegador para consultar por WhatsApp.",
    noindex: true,
  },
  "/404": {
    title: "Página no encontrada | Aleatur",
    description: "Esta página no está disponible. Volvé al catálogo para seguir explorando.",
    noindex: true,
  },
};

export function pageMetadata(route, product) {
  if (product) return {
    route: `/producto/${product.id}`,
    title: `${product.name} · ${product.brand} | Aleatur`,
    description: product.description || `Conocé ${product.name} de ${product.brand}. Código ${product.id}. Consultá precio y disponibilidad en Aleatur.`,
    image: product.webp,
  };
  const path = Object.hasOwn(pages, route) ? route : "/404";
  return { route: path, ...pages[path] };
}
