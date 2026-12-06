import { isDeepStrictEqual } from "node:util";
import { validateAdminProduct, validateHome } from "../../src/data/admin-content.js";

export function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

export const blankDraft = () => ({ products: [], photos: [], home: null });
const fields = ["id", "brand", "name", "masterName", "masterCategory", "category", "publish", "priority", "image",
  "presentation", "concentration", "description", "olfactoryFamily", "notes"];
const validId = (value) => typeof value === "string" && /^ALE-\d{4}$/.test(value);
const cleanProduct = (p) => Object.fromEntries(fields.filter((k) => Object.hasOwn(p, k))
  .map((k) => [k, typeof p[k] === "string" ? p[k].trim() : p[k]]));
const empty = (value) => value === undefined || value === null || value === "";
const sameField = (a, b) => a === b || (empty(a) && empty(b));

function checkList(list, max = 600) {
  if (Array.isArray(list) && list.length > max) throw problem(400, `La tanda admite hasta ${max} cambios por lista.`);
  if (!Array.isArray(list) || list.some((x) => !x || !validId(x.id))
    || new Set(list.map((x) => x.id)).size !== list.length) {
    throw problem(400, "La lista contiene códigos inválidos o repetidos.");
  }
}

export function prepareDraft(input, master, currentHome) {
  if (!input || !Number.isSafeInteger(input.version) || input.version < 0) throw problem(400, "Versión de borrador inválida.");
  checkList(input.products, 100);
  checkList(input.photos, 100);
  const live = new Map(master.map((p) => [p.id, p]));
  const changes = [];
  for (const item of input.products) {
    const row = live.get(item.id);
    if (!item.after || item.after.id !== item.id || (item.before !== null && item.before?.id !== item.id)) throw problem(400, "El código de la ficha es inmutable.");
    const before = item.before && cleanProduct(item.before);
    const after = cleanProduct(item.after);
    if (row && !before || !row && before) throw problem(409, `El alta o la baja de ${item.id} entró en conflicto con Sheets.`);
    if (before) {
      for (const key of fields) {
        if (!Object.hasOwn(after, key)) {
          if (Object.hasOwn(row, key)) after[key] = row[key];
          continue;
        }
        const modified = !sameField(after[key], before[key]);
        if (modified && !sameField(before[key], row[key]) && !sameField(after[key], row[key])) {
          throw problem(409, `Sheets cambió el campo ${key} de ${item.id}. Volvé a cargar la ficha.`);
        }
        if (!modified && Object.hasOwn(row, key)) after[key] = row[key];
      }
    }
    validateAdminProduct(after, { published: false });
    for (const key of ["masterName", "masterCategory"]) {
      if (after[key] != null && (typeof after[key] !== "string" || after[key].length > 250)) throw problem(400, "Dato maestro inválido.");
    }
    if (item.reconcilePublish !== undefined && typeof item.reconcilePublish !== "boolean") throw problem(400, "Estado de publicación inválido.");
    const base = row ? cleanProduct(row) : null;
    if (!base || !isDeepStrictEqual(base, after) || item.reconcilePublish) {
      changes.push({ id: item.id, before: base, after, ...(item.reconcilePublish ? { reconcilePublish: true } : {}) });
    }
  }
  const known = new Set([...live.keys(), ...changes.map((c) => c.id)]);
  const photos = input.photos.map((p) => {
    if (!known.has(p.id) || typeof p.fileId !== "string" || !/^[A-Za-z0-9_-]{8,180}$/.test(p.fileId)) throw problem(400, "Foto o producto inválido.");
    const kind = p.backgroundTreatment?.kind;
    const reason = String(p.backgroundTreatment?.reason ?? "").trim();
    if (!["native", "photograph"].includes(kind) || reason.length > 600 || (kind === "photograph" && !reason)) {
      throw problem(400, "Revisá el tratamiento de fondo e indicá el motivo si conservás la fotografía completa.");
    }
    let crop;
    if (p.crop != null) {
      crop = Object.fromEntries(["left", "top", "width", "height"].map((k) => [k, p.crop[k]]));
      if (!Object.values(crop).every(Number.isSafeInteger) || crop.left < 0 || crop.top < 0 || crop.width < 1 || crop.height < 1) throw problem(400, "El encuadre es inválido.");
    }
    return { id: p.id, fileId: p.fileId, ...(crop ? { crop } : {}), backgroundTreatment: { kind, ...(reason ? { reason } : {}) } };
  });
  if (new Set(photos.map((p) => p.fileId)).size !== photos.length) throw problem(400, "Una misma foto no puede asignarse a dos productos.");
  const home = input.home == null ? null : validateHome(input.home);
  return { products: changes, photos, home: isDeepStrictEqual(home, currentHome) ? null : home };
}

export function assertNotEmpty(draft) {
  if (!draft.products.length && !draft.photos.length && !draft.home) throw problem(400, "No hay cambios para publicar.");
}
