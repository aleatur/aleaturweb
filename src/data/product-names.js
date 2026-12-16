import { catalogColor } from "./catalog-fields.js";
import verifiedSearchAliases from "./product-search-aliases.json" with { type: "json" };

const familyNames = new Map([
  ["lattafa", {
    shortPrefix: /^(set\s+)?bao(?=\s|$)/i,
    fullPrefix: /^(set\s+)?badee\s+al\s+oud(?=\s|$)/i,
    shortName: "BAO",
    fullName: "Badee Al Oud",
  }],
  ["armaf", {
    shortPrefix: /^(set\s+)?cdn(?=\s|$)/i,
    fullPrefix: /^(set\s+)?club\s+de\s+nuit(?=\s|$)/i,
    shortName: "CDN",
    fullName: "Club de Nuit",
  }],
]);

function productFamily(brand) {
  return familyNames.get(brand.trim().toLowerCase());
}

function colorKey(value) {
  return value.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function withoutColorSuffix(name, color) {
  const suffix = name.match(/\s+\(([^()]+)\)\s*$/u);
  return suffix && catalogColor(color) && colorKey(suffix[1]) === colorKey(color)
    ? name.slice(0, suffix.index) : name;
}

export function productDisplayName({ brand, name, color }) {
  const cleanName = withoutColorSuffix(name, color);
  const family = productFamily(brand);
  return family ? cleanName.replace(family.shortPrefix, (_match, setPrefix = "") => setPrefix + family.fullName) : cleanName;
}

export function productSearchNames(product) {
  const { id, brand, name } = product;
  const full = productDisplayName(product);
  const family = productFamily(brand);
  const short = family ? full.replace(family.fullPrefix, (_match, setPrefix = "") => setPrefix + family.shortName) : full;
  // Only use master names and nicknames while the published identity still matches.
  const historic = verifiedSearchAliases[id];
  const aliases = historic && historic[0] === brand.trim().toLowerCase() && historic[1] === full.trim().toUpperCase() ? historic[2] : [];
  return [...new Set([name, full, short, ...aliases])];
}
