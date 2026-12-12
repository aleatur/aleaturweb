import { catalogColor } from "./catalog-fields.js";

const familyNames = new Map([
  ["lattafa", {
    shortPrefix: /^bao\s+(?=\S)/i,
    fullPrefix: /^badee\s+al\s+oud\s+(?=\S)/i,
    shortName: "BAO",
    fullName: "Badee Al Oud",
  }],
  ["armaf", {
    shortPrefix: /^cdn\s+(?=\S)/i,
    fullPrefix: /^club\s+de\s+nuit\s+(?=\S)/i,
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
  return family ? cleanName.replace(family.shortPrefix, `${family.fullName} `) : cleanName;
}

export function productSearchNames(product) {
  const { brand, name } = product;
  const family = productFamily(brand);
  if (!family) return [name];
  const full = productDisplayName(product);
  const alias = full === name ? name.replace(family.fullPrefix, `${family.shortName} `) : full;
  return alias === name ? [name] : [name, alias];
}
