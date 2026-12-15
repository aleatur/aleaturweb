export const contactNumber = "5491140302499";
export const adminOrigin = "https://admin.aleaturperfumes.com.ar";
export const storeOrigin = "https://www.aleaturperfumes.com.ar";
export const instagramUrl = "https://www.instagram.com/aleatur.perfumeria/";
export const facebookPageUrl = "https://www.facebook.com/profile.php?id=61597336741636";
export const storefrontSummary = "Perfumería online · Envíos a toda la Argentina";
export const storeLogoPath = "/brand/aleatur-emblem.png";

export function createWhatsAppUrl(product) {
  const message = product
    ? `Hola, quería consultar por ${product.name}.`
    : "Hola, estuve viendo los productos de Aleatur y quería hacer una consulta.";

  return `https://wa.me/${contactNumber}?text=${encodeURIComponent(message)}`;
}

export const whatsappUrl = createWhatsAppUrl();

function normalizeBrandWords(value) {
  return value.normalize("NFD").toLowerCase().replace(/[\p{M}'’‘ʼ]/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function selectionProductLabel({ brand, name }) {
  const displayBrand = brand?.trim();
  if (!displayBrand) return name;
  const brandWords = normalizeBrandWords(displayBrand);
  const nameWords = normalizeBrandWords(name);
  return brandWords && ` ${nameWords} `.includes(` ${brandWords} `) ? name : `${displayBrand} — ${name}`;
}

export function createSelectionWhatsAppLinks(products) {
  const prefix = "Hola, quisiera consultar precio y disponibilidad de estos productos:\n";
  const links = [];
  let lines = [];
  const urlFor = (items) => `https://wa.me/${contactNumber}?text=${encodeURIComponent(prefix + items.join("\n"))}`;
  for (const product of products) {
    const label = selectionProductLabel(product);
    const fullLine = `• ${label}`;
    let line = fullLine;
    if (urlFor([line]).length > 1800) {
      // Shorten the label, never fall back to an internal ID.
      const characters = Array.from(label);
      let low = 0, high = characters.length - 1;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (urlFor([`• ${characters.slice(0, middle).join("")}…`]).length <= 1800) low = middle;
        else high = middle - 1;
      }
      line = `• ${characters.slice(0, low).join("")}…`;
    }
    if (lines.length && urlFor([...lines, line]).length > 1800) {
      links.push({ url: urlFor(lines), count: lines.length });
      lines = [];
    }
    lines.push(line);
  }
  if (lines.length) links.push({ url: urlFor(lines), count: lines.length });
  return links;
}
