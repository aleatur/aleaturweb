const pages = {
  "/admin": {
    title: "Administración | Aleatur",
    description: "Administración del catálogo y la portada de Aleatur.",
    origin: "https://admin.aleaturperfumes.com.ar",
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
  "/aleatur-admin": {
    title: "Aleatur Admin | Gestión del catálogo y las fotos",
    description: "Conocé Aleatur Admin, el panel de la perfumería para administrar su catálogo de Google Sheets, sus fotos de Google Drive y la portada de la web.",
    origin: "https://www.aleaturperfumes.com.ar",
  },
  "/privacidad": {
    title: "Política de privacidad | Aleatur",
    description: "Cómo Aleatur trata los datos del sitio y de Aleatur Admin, los permisos de Google y Vercel, y cómo solicitar acceso, corrección o eliminación.",
    origin: "https://www.aleaturperfumes.com.ar",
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
    origin: "https://aleatur.vercel.app",
    route: `/producto/${product.id}`,
    title: `${product.name} · ${product.brand} | Aleatur`,
    description: product.description || `Conocé ${product.name} de ${product.brand}. Código ${product.id}. Consultá precio y disponibilidad en Aleatur.`,
    image: product.webp,
  };
  const path = Object.hasOwn(pages, route) ? route : "/404";
  return { origin: "https://aleatur.vercel.app", route: path, ...pages[path] };
}
