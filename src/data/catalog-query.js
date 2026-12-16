import { catalogColor } from "./catalog-fields.js";
import { getPerfumerPortrait } from "./perfumer-portraits.js";
import { productDisplayName, productSearchNames } from "./product-names.js";

export const FIVE_COLUMN_PAGE_SIZE = 25;
export const COMPACT_PAGE_SIZE = 24;
export const defaultFilters = { query: "", category: "", brand: "", order: "marca", page: 1 };
const REFERENCE_MATCH_SCORE = 0.5;

export function normalize(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es").replace(/[^a-z0-9]+/g, " ").trim();
}

export function readFilters(search, products) {
  const params = new URLSearchParams(search);
  const category = products.some((item) => item.category === params.get("categoria")) ? params.get("categoria") : "";
  const requestedBrand = params.get("marca") ?? "";
  const brandKey = normalize(requestedBrand);
  const brands = products.filter((item) => !category || item.category === category).map((item) => item.brand);
  const brand = brands.includes(requestedBrand) ? requestedBrand : brands.find((name) => brandKey && normalize(name) === brandKey) ?? "";
  const query = (params.get("q") ?? "").slice(0, 120);
  const order = ["marca", "nombre", "relevancia"].includes(params.get("orden")) ? params.get("orden") : query.trim() ? "relevancia" : "marca";
  const requestedPage = Number(params.get("pagina"));
  return { query, category, brand, order, page: Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1 };
}

export function catalogUrl(filters) {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set("q", filters.query.trim());
  if (filters.category) params.set("categoria", filters.category);
  if (filters.brand) params.set("marca", filters.brand);
  if (filters.order !== (filters.query.trim() ? "relevancia" : "marca")) params.set("orden", filters.order);
  if (filters.page > 1) params.set("pagina", String(filters.page));
  return `/catalogo${params.size ? `?${params}` : ""}`;
}

function containsTokens(fields, tokens) {
  const compact = fields.map((field) => field.replaceAll(" ", "")).join(" ");
  return tokens.every((token) => compact.includes(token));
}

function normalizeSearchName(value, timeSeparator = "") {
  // Keep "9 P.M." together so the 9 can't match an unrelated catalog ID.
  // Typo suggestions compare individual words and also accept "PM" alone.
  return normalize(value).replace(/\b(\d{1,2}) ?([ap]) ?m\b/g, `$1${timeSeparator}$2m`);
}

function searchNames(product, tokens) {
  const names = productSearchNames(product);
  // Only add the category for explicit searches, so "las" does not match every splash.
  if (product.category === "BODY_MISTS" && tokens.some((token) => ["body", "splash", "bodysplash"].includes(token))) {
    return names.map((name) => `Body splash ${name}`);
  }
  return names;
}

function score(product, query, tokens) {
  if (!query) return 1;
  const id = normalize(product.id);
  const names = searchNames(product, tokens).map((name) => normalizeSearchName(name));
  const brand = normalize(product.brand);
  // Brand and name can run together ("lattafakham"). Keep the ID separate
  // so that the end of "Mayar" followed by "ALE-0178" cannot match "Yara".
  const fields = names.map((name) => [`${brand} ${name}`, id]);
  const nameScores = names.map((name, index) => {
    if (name === query || name.replaceAll(" ", "") === query || id === query) return 100;
    const [identity] = fields[index];
    if (identity === query || `${name} ${brand}` === query || identity.replaceAll(" ", "") === query) return 90;
    if (!containsTokens(fields[index], tokens)) return 0;
    return name.startsWith(query) ? 50 : name.includes(query) ? 20 : 1;
  });
  const bestNameScore = Math.max(...nameScores);
  if (bestNameScore) return bestNameScore;
  const color = normalize(catalogColor(product.color));
  const searchable = color ? fields.map((values) => [...values, color]) : fields;
  if (color && searchable.some((values) => containsTokens(values, tokens))) return 0.75;
  if (!product.olfactoryReference) return 0;
  const credit = normalize(getPerfumerPortrait(product)?.name ?? "");
  const reference = normalize(product.olfactoryReference);
  return searchable.some((values) => containsTokens([...values, reference, credit], tokens)) ? REFERENCE_MATCH_SCORE : 0;
}

export function queryCatalog(products, filters, pageSize = FIVE_COLUMN_PAGE_SIZE) {
  const query = normalizeSearchName(filters.query);
  const tokens = query.split(" ");
  const compare = (a, b) => a.localeCompare(b, "es", { sensitivity: "base", numeric: true });
  const ranked = products.filter((item) => (!filters.category || item.category === filters.category) && (!filters.brand || item.brand === filters.brand))
    .map((product) => ({ product, name: productDisplayName(product), score: score(product, query, tokens) })).filter((item) => item.score > 0);
  ranked.sort((a, b) => (filters.order === "relevancia" ? b.score - a.score : 0)
    || (filters.order === "nombre" ? 0 : compare(a.product.brand, b.product.brand))
    || compare(a.name, b.name) || compare(a.product.id, b.product.id));
  const total = ranked.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(filters.page, pages);
  const visible = ranked.slice((page - 1) * pageSize, page * pageSize);
  return { total, pages, page, items: visible.map((item) => item.product),
    showReferences: Boolean(query) };
}

export function safeReturnUrl(value) {
  if (!value) return "/catalogo";
  try {
    const url = new URL(value, "https://aleatur.local");
    if (url.origin === "https://aleatur.local" && ["/catalogo", "/seleccion"].includes(url.pathname)) return url.pathname + url.search;
  } catch { /* Invalid return URLs fall back to the catalog. */ }
  return "/catalogo";
}

function distance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= right.length; j += 1) row[j] = Math.min(row[j - 1] + 1, previous[j] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
    previous = row;
  }
  return previous[right.length];
}

export function suggestProducts(products, filters) {
  const tokens = normalizeSearchName(filters.query, " ").split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  return products.filter((product) => (!filters.category || product.category === filters.category) && (!filters.brand || product.brand === filters.brand))
    .filter((product) => searchNames(product, tokens).some((name) => {
      const words = normalizeSearchName(`${product.brand} ${name} ${catalogColor(product.color)}`, " ").split(" ");
      return tokens.every((token) => words.some((word) => word === token || (token.length >= 4 && Math.abs(word.length - token.length) <= 1 && distance(word, token) <= 1)));
    })).slice(0, 3);
}

export function rememberCatalog(productId) {
  try {
    sessionStorage.setItem("aleatur.catalog.return", JSON.stringify({ url: location.pathname + location.search, y: scrollY, productId }));
  } catch { /* Navigation remains usable without browser storage. */ }
}
