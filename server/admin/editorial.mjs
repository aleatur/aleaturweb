import { createHash } from "node:crypto";
import { validateAdminProduct } from "../../src/data/admin-content.js";
import { catalogColor, withoutCatalogPresentation } from "../../src/data/catalog-fields.js";
import { problem } from "./drafts.mjs";

export const editorialHeaders = Object.freeze({
  volume: "ML", audience: "PÚBLICO", olfactoryFamily: "FAMILIA", olfactoryReference: "REFERENCIA", notes: "NOTAS",
  concentration: "CONCENTRACION",
});
const perfumeKeys = ["volume", "audience", "olfactoryFamily", "olfactoryReference", "notes", "concentration"];
const mistKeys = ["volume", "audience", "olfactoryReference", "notes"];
const yaraSetId = "ALE-0200";
const giftSetCategory = "GIFT SET";
const yaraKeys = ["volume", "audience", "concentration", "description"];
const keys = [...new Set([...perfumeKeys, ...mistKeys, ...yaraKeys, "category", "color"])];

function detailKeys(product, row) {
  const category = row?.masterCategory?.trim().toLowerCase();
  if (category === "perfume") return perfumeKeys;
  if (category === "fragrance mist" && product.category === "BODY_MISTS") return mistKeys;
  if (category === "gift set" && product.id === yaraSetId) {
    return row.storeCategory?.trim() === giftSetCategory ? ["category", ...yaraKeys] : yaraKeys;
  }
  return [];
}

function yaraDescription(row) {
  // This set stores introductory copy and box contents in FAMILIA, REFERENCIA and NOTAS.
  return [row.olfactoryFamily, row.olfactoryReference, row.notes]
    .map((part) => String(part ?? "").trim().replace(/\s*•\s*/gu, "\n\n• "))
    .filter(Boolean).join("\n\n");
}

// Preserve the reviewed pilot spelling and Lattafa's verified audience only
// while its source cells still have the corresponding original Sheet values.
const atlas = {
  audience: ["Hombre", "Unisex"],
  olfactoryFamily: ["Citrica", "Cítrica"],
  olfactoryReference: ["Symphony de Louis Vuitton", "Symphony, de Louis Vuitton"],
  notes: [
    "SALIDA: Bergamota, jengibre, limón CORAZON: Muguete, notas marinas FONDO: Pachulí, musgo de roble, Ambroxan, almizcle",
    "Salida: Bergamota, jengibre, limón. Corazón: Muguete y notas marinas. Fondo: Pachulí, musgo de roble, ambroxan y almizcle.",
  ],
};

function sheetValue(id, key, raw) {
  const value = String(raw ?? "").trim();
  if (!value || (key === "concentration" && /^(?:N\/?A|no aplica)$/i.test(value))) return "";
  if (key === "volume") {
    if (!/^\d+(?:[.,]\d+)?(?:\s*ml)?$/i.test(value) || !(Number.parseFloat(value.replace(",", ".")) > 0)) {
      throw problem(409, `Revisá el volumen (ML) de ${id} en la pestaña Catálogo.`);
    }
    return value.replace(/\s*ml$/i, "") + " ml";
  }
  if (id === "ALE-0408" && atlas[key]?.[0] === value) return atlas[key][1];
  return value;
}

export function editorialPlan(catalog, rows) {
  const source = new Map(rows.map((row) => [row.id, row]));
  const changes = [];
  for (const product of catalog) {
    const row = source.get(product.id);
    if (product.publish !== true) continue;
    const sourceKeys = detailKeys(product, row);
    const reviewedKeys = row && Object.hasOwn(row, "color") ? [...sourceKeys, "color"] : sourceKeys;
    const fields = reviewedKeys.flatMap((key) => {
      const before = product[key] ?? "";
      const after = key === "description" ? yaraDescription(row)
        : key === "category" ? giftSetCategory : key === "color" ? catalogColor(row.color) : sheetValue(product.id, key, row[key]);
      return before === after ? [] : [{ key, before, after }];
    });
    if (!fields.length) continue;
    try {
      validateAdminProduct({ ...product, ...Object.fromEntries(fields.map(({ key, after }) => [key, after])) }, { published: true });
    } catch (error) {
      throw problem(409, `Revisá los datos de ${product.id}: ${error.message}`);
    }
    changes.push({ id: product.id, name: product.name, brand: product.brand, fields });
  }
  changes.sort((a, b) => a.id.localeCompare(b.id));
  return { changes, token: editorialToken(changes) };
}

export const editorialToken = (changes) => createHash("sha256").update(JSON.stringify(changes.map(({ id, fields }) =>
  [id, fields.map(({ key, before, after }) => [key, before, after])]))).digest("hex");

export function selectEditorialPlan(catalog, rows, items) {
  if (!Array.isArray(items) || !items.length || new Set(items.map((item) => item?.id)).size !== items.length ||
      items.some((item) => !/^ALE-\d{4}$/.test(item?.id) || typeof item.token !== "string" || !/^[a-f0-9]{64}$/.test(item.token))) {
    throw problem(400, "Elegí las fichas revisadas que querés publicar.");
  }
  const selected = new Map(items.map((item) => [item.id, item.token]));
  const plan = editorialPlan(catalog.filter((product) => selected.has(product.id)), rows);
  if (plan.changes.length !== selected.size ||
      plan.changes.some((change) => editorialToken([change]) !== selected.get(change.id))) {
    throw problem(409, "Los datos de las fichas elegidas cambiaron. Volvé a revisar Sheets.");
  }
  return plan;
}

export function assertEditorialPlan(changes, { allowRetired = false } = {}) {
  if (!Array.isArray(changes) || !changes.length || new Set(changes.map((row) => row?.id)).size !== changes.length ||
      changes.some((row) => !/^ALE-\d{4}$/.test(row?.id) || !Array.isArray(row.fields) || !row.fields.length ||
        new Set(row.fields.map((field) => field?.key)).size !== row.fields.length ||
        row.fields.some((field) => (!keys.includes(field?.key) && !(allowRetired && field?.key === "presentation")) || typeof field.before !== "string" ||
          typeof field.after !== "string" || field.before === field.after ||
          (field.key === "category" && (row.id !== yaraSetId || field.after !== giftSetCategory))))) {
    throw problem(409, "La revisión de fichas no es válida.");
  }
}

// Keep stored jobs readable, but revalidate and apply only fields that still exist.
function currentEditorialChanges(changes) {
  assertEditorialPlan(changes, { allowRetired: true });
  return changes.map((row) => ({ ...row, fields: row.fields.filter(({ key }) => key !== "presentation") }))
    .filter(({ fields }) => fields.length);
}

export function revalidateFrozenEditorialPlan(catalog, rows, changes) {
  const current = currentEditorialChanges(changes);
  if (!current.length) return;
  selectEditorialPlan(catalog, rows, current.map((change) => ({ id: change.id, token: editorialToken([change]) })));
}

export function applyEditorialPlan(catalog, changes) {
  const byId = new Map(currentEditorialChanges(changes).map((row) => [row.id, row.fields]));
  const products = catalog.map(withoutCatalogPresentation).map((product) => {
    const fields = byId.get(product.id);
    if (!fields) return product;
    if (product.publish !== true) throw problem(409, `Ya no está publicada la ficha ${product.id}.`);
    byId.delete(product.id);
    const next = { ...product };
    for (const { key, before, after } of fields) {
      if ((next[key] ?? "") !== before) throw problem(409, `Cambió la ficha ${product.id}. Volvé a revisar Sheets.`);
      if (after) next[key] = after;
      else delete next[key];
    }
    return validateAdminProduct(next, { published: true });
  });
  if (byId.size) throw problem(409, "Cambió el catálogo publicado. Volvé a revisar Sheets.");
  return products;
}
