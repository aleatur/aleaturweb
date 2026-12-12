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

export function productDisplayName({ brand, name }) {
  const family = productFamily(brand);
  return family ? name.replace(family.shortPrefix, `${family.fullName} `) : name;
}

export function productSearchNames(product) {
  const { brand, name } = product;
  const family = productFamily(brand);
  if (!family) return [name];
  const full = productDisplayName(product);
  const alias = full === name ? name.replace(family.fullPrefix, `${family.shortName} `) : full;
  return alias === name ? [name] : [name, alias];
}
