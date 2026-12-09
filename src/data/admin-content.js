import { optionalFields, validateOptionalFields } from "./catalog-fields.js";

export const CATEGORY_CODES = ["PERFUMES", "BODY_MISTS", "INFANTIL", "CUIDADO_CAPILAR", "GIFT SET"];
export const LANDING_SECTIONS = ["hero", "categories", "featured"];
export const HOME_SECTIONS = [...LANDING_SECTIONS, "purchase", "contact"];

export const DEFAULT_HOME = {
  hero: {
    eyebrow: "Perfumería y cuidado personal",
    title: "Encontrá tu próxima fragancia.",
    description: "Guardá tus favoritos y consultanos precio y disponibilidad por WhatsApp.",
    buttonLabel: "Explorar catálogo",
    buttonHref: "/catalogo",
  },
  categories: { title: "Explorá por categoría", order: [...CATEGORY_CODES], hidden: [] },
  featured: { title: "Para descubrir", linkLabel: "Ver catálogo" },
  purchase: {
    title: "Cómo comprar",
    steps: [
      { title: "Explorá el catálogo", description: "Buscá por producto, categoría o marca y guardá los que te interesen." },
      { title: "Consultanos", description: "Mandanos tu selección por WhatsApp." },
      { title: "Coordiná tu pedido", description: "Te confirmamos precios, disponibilidad y entrega." },
    ],
  },
  contact: { title: "¿Te ayudamos a elegir?", description: "Contanos qué estás buscando.", buttonLabel: "Escribinos por WhatsApp" },
  sections: [...HOME_SECTIONS],
  hiddenSections: [],
};

function text(value, label, limit, required = true) {
  if (typeof value !== "string" || value.length > limit || (required && !value.trim()) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) {
    throw new Error(`Revisá ${label}.`);
  }
  return value;
}

function uniqueChoices(value, allowed, label, complete = false) {
  if (!Array.isArray(value) || value.some((item) => !allowed.includes(item)) || new Set(value).size !== value.length || (complete && value.length !== allowed.length)) {
    throw new Error(`Revisá ${label}.`);
  }
  return [...value];
}

export function validateHome(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Revisá la configuración de portada.");
  const hero = { ...DEFAULT_HOME.hero, ...value.hero };
  const categories = { ...DEFAULT_HOME.categories, ...value.categories };
  const featured = { ...DEFAULT_HOME.featured, ...value.featured };
  const purchase = { ...DEFAULT_HOME.purchase, ...value.purchase };
  const contact = { ...DEFAULT_HOME.contact, ...value.contact };
  text(hero.buttonHref, "el destino del botón", 240);
  if (!/^(?:\/(?:catalogo|seleccion)(?:\?[^\s\\#]*)?|\/producto\/ALE-\d{4}|\/como-comprar(?:#(?:contacto|envios-y-pagos))?|#(?:contacto|como-comprar|inicio))$/.test(hero.buttonHref)) {
    throw new Error("Elegí un destino válido dentro de Aleatur para el botón.");
  }
  if (!Array.isArray(purchase.steps) || purchase.steps.length !== 3) throw new Error("La guía de compra necesita tres pasos.");
  return {
    hero: {
      eyebrow: text(hero.eyebrow, "el encabezado de portada", 120, false),
      title: text(hero.title, "el título de portada", 180),
      description: text(hero.description, "la descripción de portada", 600, false),
      buttonLabel: text(hero.buttonLabel, "el texto del botón", 80),
      buttonHref: hero.buttonHref,
    },
    categories: {
      title: text(categories.title, "el título de categorías", 180),
      order: uniqueChoices(categories.order, CATEGORY_CODES, "el orden de categorías", true),
      hidden: uniqueChoices(categories.hidden, CATEGORY_CODES, "las categorías ocultas"),
    },
    featured: { title: text(featured.title, "el título de destacados", 180), linkLabel: text(featured.linkLabel, "el enlace de destacados", 80) },
    purchase: {
      title: text(purchase.title, "el título de la guía", 180),
      steps: purchase.steps.map((step) => ({ title: text(step?.title, "el título del paso", 120), description: text(step?.description, "la descripción del paso", 500) })),
    },
    contact: { title: text(contact.title, "el título de contacto", 180), description: text(contact.description, "la descripción de contacto", 600, false), buttonLabel: text(contact.buttonLabel, "el botón de contacto", 80) },
    sections: uniqueChoices(value.sections ?? DEFAULT_HOME.sections, HOME_SECTIONS, "el orden de secciones", true),
    hiddenSections: uniqueChoices(value.hiddenSections ?? DEFAULT_HOME.hiddenSections, HOME_SECTIONS, "las secciones ocultas"),
  };
}

const PUBLIC_PRODUCT_FIELDS = ["id", "brand", "name", "publish", "priority", "image", "category", ...Object.values(optionalFields).map((field) => field.key)];
const PRIVATE_PRODUCT_FIELDS = ["masterName", "masterCategory"];

export function validateAdminProduct(product, { published = false } = {}) {
  if (!product || typeof product !== "object" || Array.isArray(product)) throw new Error("Revisá la ficha del producto.");
  if (Object.keys(product).some((key) => !PUBLIC_PRODUCT_FIELDS.includes(key) && !PRIVATE_PRODUCT_FIELDS.includes(key))) throw new Error("La ficha tiene campos desconocidos.");
  if (!/^ALE-\d{4}$/.test(product.id)) throw new Error("El código debe tener el formato ALE-0001.");
  text(product.brand, "la marca", 160, published);
  text(product.name, "el nombre", 240, published);
  if (product.masterName !== undefined) text(product.masterName, "el nombre maestro", 240, false);
  if (product.masterCategory !== undefined) text(product.masterCategory, "la categoría maestra", 160, false);
  if (typeof product.publish !== "boolean") throw new Error("Revisá el estado de publicación.");
  if (!CATEGORY_CODES.includes(product.category) && (published || product.category !== "")) throw new Error("Elegí una categoría válida.");
  if (product.priority !== null && (!Number.isInteger(product.priority) || product.priority < 1)) throw new Error("La prioridad debe ser un entero positivo o quedar vacía.");
  if (product.image !== "" && product.image !== product.id) throw new Error("La referencia de foto debe coincidir con el código.");
  if (published && product.image !== product.id) throw new Error(`Falta la foto de ${product.id}.`);
  validateOptionalFields(product);
  return product;
}

function publicProduct(product) {
  validateAdminProduct(product, { published: true });
  return Object.fromEntries(PUBLIC_PRODUCT_FIELDS
    .filter((key) => product[key] !== undefined && product[key] !== "")
    .map((key) => [key, product[key]]));
}

export function applyProductChanges(integrated, changes = []) {
  if (!Array.isArray(integrated) || !Array.isArray(changes)) throw new Error("Revisá los cambios de catálogo.");
  const products = new Map(integrated.filter((product) => product.publish).map((product) => [product.id, publicProduct(product)]));
  const changed = new Set();
  for (const change of changes) {
    if (!change || changed.has(change.id) || change.id !== change.after?.id || (change.before && change.id !== change.before.id)) throw new Error("Hay cambios de producto repetidos o inválidos.");
    changed.add(change.id);
    validateAdminProduct(change.after);
    const current = products.get(change.id);
    if (!current && (!change.after.publish || (change.before?.publish === true && !change.reconcilePublish))) continue;
    const next = { ...(current ?? change.after) };
    for (const key of PUBLIC_PRODUCT_FIELDS) {
      if (key !== "id" && (!change.before || change.before[key] !== change.after[key])) {
        if (change.after[key] === undefined) delete next[key];
        else next[key] = change.after[key];
      }
    }
    if (change.reconcilePublish === true) next.publish = change.after.publish;
    if (!next.publish) products.delete(change.id);
    else products.set(change.id, publicProduct(next));
  }
  const result = [...products.values()].sort((left, right) => left.id.localeCompare(right.id));
  const priorities = result.filter((product) => product.priority !== null).map((product) => product.priority);
  if (new Set(priorities).size !== priorities.length) throw new Error("Cada destacado necesita una prioridad distinta.");
  if (priorities.length > 6) throw new Error("La portada permite un producto principal y hasta cinco destacados.");
  return result;
}

export function resolveHomeProducts(catalogProducts) {
  const available = catalogProducts.filter((product) => product.publish !== false);
  const highlighted = available.filter((product) => Number.isFinite(product.priority)).sort((left, right) => left.priority - right.priority);
  const hero = highlighted[0] ?? available[0];
  return { hero, featured: highlighted.filter((product) => product.id !== hero?.id).slice(0, 5) };
}
