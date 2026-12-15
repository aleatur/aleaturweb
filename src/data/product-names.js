import { catalogColor } from "./catalog-fields.js";

// Historic names and widely used nicknames belong in search, not in product titles.
const verifiedSearchAliases = new Map([
  ["ALE-0026", ["al haramain", "L’AVENTURE CIEL", ["L’AVENTURE CIEL MASC"]]],
  ["ALE-0027", ["al haramain", "L’AVENTURE FEMME", ["L’AVENTURE FEM"]]],
  ["ALE-0028", ["al haramain", "L’AVENTURE INTENSE", ["L’AVENTURE INTENSE MAS"]]],
  ["ALE-0201", ["lattafa", "YARA", ["Yara Rosa"]]],
  ["ALE-0172", ["lattafa", "MAAHIR", ["Maahir Gold"]]],
  ["ALE-0184", ["lattafa", "QAED AL FURSAN", ["Qaed Al Fursan Black"]]],
  ["ALE-0186", ["lattafa", "QAED AL FURSAN UNLIMITED", ["Qaed Al Fursan White"]]],
  ["ALE-0202", ["lattafa", "YARA TOUS", ["Yara naranja"]]],
  ["ALE-0258", ["rave", "RAVE NOW", ["Rave Now Black"]]],
]);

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
  const historic = verifiedSearchAliases.get(id);
  const aliases = historic && historic[0] === brand.trim().toLowerCase() && historic[1] === full.trim().toUpperCase() ? historic[2] : [];
  return [...new Set([name, full, short, ...aliases])];
}
