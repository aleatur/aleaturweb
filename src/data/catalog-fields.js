export const optionalFields = {
  COLOR: { key: "color", limit: 80 },
  CONCENTRACION: { key: "concentration", limit: 120 },
  DESCRIPCION: { key: "description", limit: 1200 },
  FAMILIA_OLFATIVA: { key: "olfactoryFamily", limit: 160 },
  NOTAS: { key: "notes", limit: 600 },
  PUBLICO: { key: "audience", limit: 80 },
  REFERENCIA_OLFATIVA: { key: "olfactoryReference", limit: 240 },
  VOLUMEN: { key: "volume", limit: 80 },
};

// DUPE was a temporary marker in Sheets, not a searchable color.
export function catalogColor(value) {
  const color = typeof value === "string" ? value.trim() : "";
  return /^dupe$/i.test(color) ? "" : color;
}

export function validateOptionalFields(product) {
  for (const { key, limit } of Object.values(optionalFields)) {
    if (product[key] !== undefined && (typeof product[key] !== "string" || product[key].length > limit)) {
      throw new Error(`Invalid ${key} for ${product.id}: expected text up to ${limit} characters`);
    }
  }
}

// Legacy snapshots can be replayed without leaking the retired catalog field.
export function withoutCatalogPresentation(product) {
  if (!Object.hasOwn(product, "presentation")) return product;
  const { presentation: _retired, ...current } = product;
  return current;
}
