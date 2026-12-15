import { catalogColor } from "../data/catalog-fields.js";
import { productSearchNames } from "../data/product-names.js";

export const categoryOptions = [
  ["PERFUMES", "Perfumes"],
  ["BODY_MISTS", "Body splash"],
  ["INFANTIL", "Infantil"],
  ["CUIDADO_CAPILAR", "Cuidado capilar"],
  ["GIFT SET", "Sets de regalo"],
];

export function emptyDraft(version = 0) {
  return { version, products: [], home: null, photos: [] };
}

export function sameValue(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])];
  return keys.every((key) => sameValue(left[key], right[key]));
}

export function effectiveProducts(products, draft) {
  const byId = new Map(products.map((product) => [product.id, product]));
  for (const change of draft.products) byId.set(change.id, change.after);
  return [...byId.values()].sort((left, right) => (
    left.brand.localeCompare(right.brand, "es", { sensitivity: "base" })
    || left.name.localeCompare(right.name, "es", { sensitivity: "base" })
    || left.id.localeCompare(right.id)
  ));
}

export function updateProduct(draft, products, product, { reconcilePublish = false } = {}) {
  const existing = draft.products.find((change) => change.id === product.id);
  const before = existing?.before ?? products.find((item) => item.id === product.id) ?? null;
  const changes = draft.products.filter((change) => change.id !== product.id);
  const reconcile = reconcilePublish || existing?.reconcilePublish;
  if (!sameValue(before, product) || reconcile) {
    changes.push({ id: product.id, before, after: product, ...(reconcile ? { reconcilePublish: true } : {}) });
  }
  return { ...draft, products: changes };
}

export function nextProductId(products) {
  return `ALE-${String(Math.max(0, ...products.map((product) => Number(product.id.slice(4)) || 0)) + 1).padStart(4, "0")}`;
}

export function photoUrl(fileId) {
  return `/api/admin?action=photo&fileId=${encodeURIComponent(fileId)}`;
}

export function homePreviewProducts(products, photos, liveProducts) {
  const live = new Set(liveProducts.map((product) => product.id));
  return products.filter((product) => product.publish).map((product) => {
    const photo = photos.find((item) => item.id === product.id);
    const previewSrc = photo ? photoUrl(photo.fileId)
      : !live.has(product.id) ? `/api/admin?action=preview-photo&id=${encodeURIComponent(product.id)}` : null;
    return { ...product, avif: `/products/${product.id}.avif`, webp: `/products/${product.id}.webp`, ...(previewSrc ? { previewSrc } : {}) };
  }).sort((left, right) => left.brand.localeCompare(right.brand, "es", { sensitivity: "base" }) || left.name.localeCompare(right.name, "es", { sensitivity: "base" }));
}

export function filterProducts(products, { query = "", status = "all", category = "all" }, liveProducts, draft, masterProducts = products) {
  const master = new Map(masterProducts.map((product) => [product.id, product.publish]));
  const normalize = (value) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[\u2018\u2019]/g, "\u0027").toLocaleLowerCase("es");
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  const live = new Set(liveProducts.map((product) => product.id));
  const photos = new Set(draft.photos.map((photo) => photo.id));
  const changed = new Set(draft.products.map((change) => change.id));
  return products.filter((product) => {
    const text = normalize(`${product.id} ${product.brand} ${productSearchNames(product).join(" ")} ${product.masterName ?? ""} ${catalogColor(product.color)}`);
    if (!words.every((word) => text.includes(word))) return false;
    if (category !== "all" && product.category !== category) return false;
    if (status === "publish" && !product.publish) return false;
    if (status === "hidden" && product.publish) return false;
    if (status === "missing-photo" && (live.has(product.id) || photos.has(product.id))) return false;
    if (status === "differences" && product.publish === live.has(product.id) && (master.get(product.id) ?? product.publish) === live.has(product.id)) return false;
    if (status === "draft" && !changed.has(product.id) && !photos.has(product.id)) return false;
    return true;
  });
}

export const releaseLabels = {
  queued: "En espera",
  pending: "En espera",
  preparing: "Preparando fotos",
  processing: "Preparando publicación",
  syncing: "Actualizando catálogo",
  committed: "Cambio guardado",
  building: "Construyendo sitio",
  deploying: "Publicando",
  verifying: "Verificando producción",
  validating: "Validando cambios",
  complete: "En línea",
  live: "En línea",
  published: "En línea",
  succeeded: "En línea",
  completed: "En línea",
  failed: "Requiere atención",
  error: "Requiere atención",
};

export function releaseRunning(release) {
  return !["complete", "live", "published", "succeeded", "completed", "failed", "error", "cancelled"].includes(release.status);
}

export function releaseNeedsRecovery(release) {
  return release.status === "failed" && ["syncing", "deploying", "verifying"].includes(release.phase);
}

export function canRetryRelease(release, version, now = Date.now()) {
  if (!release || release.version !== version) return false;
  if (["failed", "error"].includes(release.status)) return true;
  return releaseRunning(release) && now - new Date(release.updatedAt ?? release.createdAt).getTime() >= 10 * 60 * 1000;
}

export function visibilityCandidates(master, liveProducts, draft) {
  const live = new Set(liveProducts.map(({ id }) => id));
  const staged = new Map(draft.products.map((change) => [change.id, change]));
  return new Map(master.flatMap((row) => {
    const change = staged.get(row.id);
    const publish = change && change.before?.publish !== change.after.publish ? change.after.publish : row.publish;
    const online = live.has(row.id);
    return change?.before === null || (publish === online && publish === row.publish) ? [] : [
      [row.id, { id: row.id, name: row.name, master: row.publish, online, publish }],
    ];
  }));
}

export function visibilityBatches(items) {
  const batches = [];
  for (let start = 0; start < items.length; start += 100) batches.push(items.slice(start, start + 100));
  return batches;
}

export function sheetsReleaseStatus(release) {
  if (["deploying", "verifying", "complete"].includes(release.phase)) return "Confirmado";
  if (release.phase === "syncing") return release.status === "failed" ? "Por verificar; puede haber cambios guardados" : "Actualizando";
  return "Pendiente";
}
