import { resolveHomeProducts } from "./admin-content.js";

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

export function publishedHomeIds(ids, publish, products) {
  if (!Array.isArray(ids) || !Array.isArray(publish) || key(ids[0]) !== "ID" || key(publish[0]) !== "PUBLICAR") {
    throw new Error("Faltan encabezados para la rotación de portada.");
  }
  const publicIds = new Set(products.filter((product) => product.publish === true).map((product) => product.id));
  return new Set(ids.map((id) => String(id ?? "").trim()).filter((id, index) => (
    idPattern.test(id) && publicIds.has(id) && key(publish[index]) === "SI"
  )));
}

export function stockFromColumns(codes, states, eligibleIds) {
  if (!Array.isArray(codes) || !Array.isArray(states) || key(codes[0]) !== "CODIGO" || key(states[0]) !== "ESTADO") {
    throw new Error("Faltan los encabezados de stock de Movimientos.");
  }
  return [...new Set(codes.map((code) => String(code ?? "").trim().toUpperCase()).filter((code, index) => (
    eligibleIds.has(code) && key(states[index]) === "STOCK"
  )))];
}

export function rotationFromColumns(ids, publish, positions, products) {
  if (!Array.isArray(positions) || key(positions[0]) !== "PORTADA") {
    throw new Error("Faltan encabezados para la rotación de portada.");
  }
  const liveIds = publishedHomeIds(ids, publish, products);
  const pools = Array.from({ length: slotCount }, () => []);
  const used = new Set();
  for (let index = 1; index < ids.length; index++) {
    const id = String(ids[index] ?? "").trim();
    const slot = slotFor(positions[index]);
    if (slot < 0 || key(publish[index]) !== "SI" || !liveIds.has(id)) continue;
    if (used.has(id)) throw new Error("Hay un ID repetido en la lista de portada.");
    used.add(id);
    pools[slot].push(id);
  }
  // Keep the fixed design if any of the six reserved positions has no eligible product.
  return pools.every((group) => group.length) ? pools : null;
}

function pickFromPool(pool, live, seen, previousId, random) {
  if (!Array.isArray(pool) || pool.length > 2000) return undefined;
  const available = pool.filter((id) => typeof id === "string" && live.has(id) && !seen.has(id));
  const withoutPrevious = available.filter((id) => id !== previousId);
  const candidates = withoutPrevious.length ? withoutPrevious : available;
  return live.get(candidates[Math.floor(random() * candidates.length)]);
}

export function pickHomeRotation(pools, products, previousIds, random = Math.random) {
  if (!Array.isArray(pools) || pools.length !== slotCount) return null;
  const live = new Map(products.filter((p) => p.publish === true).map((p) => [p.id, p]));
  const seen = new Set();
  const slots = [];
  for (const [index, pool] of pools.entries()) {
    const product = pickFromPool(pool, live, seen, previousIds?.[index], random);
    if (!product) return null;
    seen.add(product.id);
    slots.push(product);
  }
  return { hero: slots[0], featured: slots.slice(1) };
}

function shuffle(items, random) {
  for (let index = items.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

export function pickStockHomeRotation(stockIds, pools, products, previousIds, random = Math.random) {
  if (!Array.isArray(stockIds) || !stockIds.length) return null;
  const live = new Map(products.filter((product) => product.publish === true).map((product) => [product.id, product]));
  const eligibleStock = [...new Set(stockIds)].filter((id) => live.has(id));
  if (!eligibleStock.length) return null;
  const [hero, ...featured] = shuffle(eligibleStock, random).slice(0, slotCount).map((id) => live.get(id));
  const seen = new Set([hero.id, ...featured.map(({ id }) => id)]);

  // Only fill the spaces left after stock, using the existing editorial positions first.
  const editorialSlots = shuffle(Array.from({ length: slotCount - 1 }, (_, index) => index + 1), random);
  for (const slot of editorialSlots) {
    if (featured.length === slotCount - 1) break;
    const product = pickFromPool(pools?.[slot], live, seen, previousIds?.[slot], random);
    if (!product) continue;
    featured.push(product);
    seen.add(product.id);
  }
  if (featured.length < slotCount - 1) {
    const fallback = resolveHomeProducts([...live.values()]);
    for (const product of [...fallback.featured, fallback.hero].filter(Boolean)) {
      if (seen.has(product.id)) continue;
      featured.push(product);
      seen.add(product.id);
      if (featured.length === slotCount - 1) break;
    }
  }

  // The fifth card is either surplus stock or editorial, so compact layouts keep priority.
  const wideOnly = featured[slotCount - 2];
  shuffle(featured, random);
  return { hero, featured, wideOnlyFeaturedIndex: featured.indexOf(wideOnly) };
}
