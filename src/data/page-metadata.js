import { editorialPages } from "./editorial-pages.js";
import { productDisplayName } from "./product-names.js";
import { adminOrigin, storeOrigin } from "../site.js";

const pages = {
  ...editorialPages,
  "/admin": {
    title: "Administración | Aleatur",
    description: "Administración del catálogo y la portada de Aleatur.",
    origin: adminOrigin,
    noindex: true,
  },
  "/": {
    title: "Aleatur Perfumes | Perfumería y cuidado personal",
    description: "Descubrí perfumes y cuidado personal. Explorá el catálogo, guardá tus elegidos y consultanos por WhatsApp.",
  },
  "/como-comprar": {
    title: "Cómo comprar en Aleatur | Envíos a toda la Argentina",
    description: "Elegí tu fragancia con ayuda por WhatsApp y conocé cómo hacer un pedido en Aleatur, los envíos a toda la Argentina y las formas de pago.",
  },
  "/catalogo": {
    title: "Catálogo de perfumes y body splash | Aleatur",
    description: "Explorá perfumes, body splash y cuidado personal. Buscá por nombre, marca o referencia olfativa y consultanos por WhatsApp.",
  },
  "/aleatur-admin": {
    title: "Aleatur Admin | Gestión del catálogo y las fotos",
    description: "Conocé Aleatur Admin, el panel de la perfumería para administrar su catálogo de Google Sheets, sus fotos de Google Drive y la portada de la web.",
  },
  "/privacidad": {
    title: "Política de privacidad | Aleatur",
    description: "Cómo Aleatur trata los datos del sitio y de Aleatur Admin, los permisos de Google y Vercel, y cómo solicitar acceso, corrección o eliminación.",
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
    origin: storeOrigin,
    route: `/producto/${product.id}`,
    title: `${productDisplayName(product)} · ${product.brand} | Aleatur`,
    description: productSummary(product),
    image: product.webp,
  };
  const path = Object.hasOwn(pages, route) ? route : "/404";
  return { origin: storeOrigin, route: path, ...pages[path] };
}

export function productSummary(product) {
  const details = [product.concentration, product.volume, product.olfactoryFamily].filter(Boolean).join(" · ");
  const name = `${productDisplayName(product)} de ${product.brand}`;
  const primary = `Conocé ${name}${details ? ` (${details})` : ""}.`;
  const reference = product.olfactoryReference ? ` Referencia olfativa: ${product.olfactoryReference}.` : "";
  const combined = `${primary}${reference} Consultá disponibilidad por WhatsApp en Aleatur.`.replace(/\bALE-\d{4}\b/gi, "").replace(/\s+/g, " ").trim();
  if (combined.length <= 175) return combined;
  const suffix = "…";
  return combined.slice(0, 174).replace(/\s+\S*$/, "").replace(/[·,:; ]+$/, "") + suffix;
}
