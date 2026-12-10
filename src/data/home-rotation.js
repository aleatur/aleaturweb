import { resolveHomeProducts } from "./admin-content.js";

const slotCount = 6;
const idPattern = /^ALE-\d{4}$/;
const numberedHighlight = /^(?:DESTACADO |DEST-)([1-5])$/;

const key = (value) => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "")
  .trim().toUpperCase().replace(/\s+/g, " ");

function slotFor(label) {
  if (label === "PERFUME PRINCIPAL" || label === "PRINCIPAL") return 0;
  if (label === "DESTACADO") return 1;
  const match = numberedHighlight.exec(label);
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
  const roles = positions.map(key);
  // During migration, any generic highlight joins the numbered highlights in one pool.
  const grouped = roles.includes("DESTACADO") || !roles.some((role) => numberedHighlight.test(role));
  const pools = Array.from({ length: grouped ? 2 : slotCount }, () => []);
  const used = new Set();
  for (let index = 1; index < ids.length; index++) {
    const id = String(ids[index] ?? "").trim();
    const slot = slotFor(roles[index]);
    if (slot < 0 || key(publish[index]) !== "SI" || !liveIds.has(id)) continue;
    if (used.has(id)) throw new Error("Hay un ID repetido en la lista de portada.");
    used.add(id);
    pools[grouped ? Math.min(slot, 1) : slot].push(id);
  }
  if (grouped) return pools.some((group) => group.length) ? pools : null;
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
  if (!Array.isArray(pools) || (pools.length !== 2 && pools.length !== slotCount)) return null;
  const live = new Map(products.filter((p) => p.publish === true).map((p) => [p.id, p]));
  const seen = new Set();
  if (pools.length === 2) {
    const hero = pickFromPool(pools[0], live, seen, previousIds?.[0], random) ?? resolveHomeProducts([...live.values()]).hero;
    if (!hero) return null;
    const featured = [];
    fillFeatured(hero, featured, pools, live, previousIds, random);
    return { hero, featured };
  }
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

function fillFeatured(hero, featured, pools, live, previousIds, random) {
  const seen = new Set([hero.id, ...featured.map(({ id }) => id)]);
  const grouped = pools?.length === 2;
  const slots = Array.from({ length: slotCount - 1 }, (_, index) => index + 1);
  const editorialSlots = grouped ? slots : shuffle(slots, random);
  for (const slot of editorialSlots) {
    if (featured.length === slotCount - 1) break;
    const product = pickFromPool(pools?.[grouped ? 1 : slot], live, seen, previousIds?.[slot], random);
    if (!product) continue;
    featured.push(product);
    seen.add(product.id);
  }
  if (featured.length < slotCount - 1) {
    const principals = new Set(grouped ? pools[0] : []);
    const fallback = resolveHomeProducts([...live.values()].filter(({ id }) => !seen.has(id) && !principals.has(id)));
    for (const product of [fallback.hero, ...fallback.featured].filter(Boolean)) {
      featured.push(product);
      if (featured.length === slotCount - 1) break;
    }
  }
}

export function pickStockHomeRotation(stockIds, pools, products, previousIds, random = Math.random) {
  if (!Array.isArray(stockIds) || !stockIds.length) return null;
  const live = new Map(products.filter((product) => product.publish === true).map((product) => [product.id, product]));
  const eligibleStock = [...new Set(stockIds)].filter((id) => live.has(id));
  if (!eligibleStock.length) return null;
  const [hero, ...featured] = shuffle(eligibleStock, random).slice(0, slotCount).map((id) => live.get(id));
  fillFeatured(hero, featured, pools, live, previousIds, random);

  // The fifth card is either surplus stock or editorial, so compact layouts keep priority.
  const wideOnly = featured[slotCount - 2];
  shuffle(featured, random);
  return { hero, featured, wideOnlyFeaturedIndex: featured.indexOf(wideOnly) };
}

// A successful Sheet response can exclude a product still present in the deployed catalog.
// Without a successful response, HomePage itself uses the published deployment snapshot.
export function selectLiveHomeProducts({ pools, stockIds, eligibleIds }, products, previousIds, random = Math.random) {
  if (!Array.isArray(eligibleIds)) return null;
  const allowed = new Set(eligibleIds);
  const eligible = products.filter(({ id }) => allowed.has(id));
  const rotated = pickStockHomeRotation(stockIds, pools, eligible, previousIds, random)
    ?? pickHomeRotation(pools, eligible, previousIds, random);
  return rotated ?? { ...resolveHomeProducts(eligible), wideOnlyFeaturedIndex: 4 };
}
