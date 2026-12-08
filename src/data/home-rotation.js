const slotCount = 6;
const idPattern = /^ALE-\d{4}$/;

const key = (value) => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "")
  .trim().toUpperCase().replace(/\s+/g, " ");

function slotFor(value) {
  const label = key(value);
  if (label === "PERFUME PRINCIPAL" || label === "PRINCIPAL") return 0;
  const match = /^(?:DESTACADO |DEST-)([1-5])$/.exec(label);
  return match ? Number(match[1]) : -1;
}

export function rotationFromColumns(ids, publish, positions, products) {
  if (!Array.isArray(ids) || !Array.isArray(publish) || !Array.isArray(positions) ||
      key(ids[0]) !== "ID" || key(publish[0]) !== "PUBLICAR" || key(positions[0]) !== "PORTADA") {
    throw new Error("Faltan encabezados para la rotación de portada.");
  }
  const liveIds = new Set(products.filter((p) => p.publish === true).map((p) => p.id));
  const pools = Array.from({ length: slotCount }, () => []);
  const used = new Set();
  for (let index = 1; index < ids.length; index++) {
    const id = String(ids[index] ?? "").trim();
    const slot = slotFor(positions[index]);
    if (slot < 0 || key(publish[index]) !== "SI" || !liveIds.has(id) || !idPattern.test(id)) continue;
    if (used.has(id)) throw new Error("Hay un ID repetido en la lista de portada.");
    used.add(id);
    pools[slot].push(id);
  }
  // Keep the fixed design if any of the six reserved positions has no eligible product.
  return pools.every((group) => group.length) ? pools : null;
}

export function pickHomeRotation(pools, products, previousIds, random = Math.random) {
  if (!Array.isArray(pools) || pools.length !== slotCount) return null;
  const live = new Map(products.filter((p) => p.publish === true).map((p) => [p.id, p]));
  const seen = new Set();
  const slots = [];
  for (const [index, pool] of pools.entries()) {
    if (!Array.isArray(pool) || pool.length > 2000) return null;
    const available = pool.filter((id) => typeof id === "string" && live.has(id) && !seen.has(id));
    if (!available.length) return null;
    const withoutPrevious = available.filter((id) => id !== previousIds?.[index]);
    const candidates = withoutPrevious.length ? withoutPrevious : available;
    const selected = candidates[Math.floor(random() * candidates.length)];
    seen.add(selected);
    slots.push(live.get(selected));
  }
  return { hero: slots[0], featured: slots.slice(1) };
}
