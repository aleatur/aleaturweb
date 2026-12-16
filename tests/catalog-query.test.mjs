import assert from "node:assert/strict";
import test from "node:test";
import { catalogUrl, defaultFilters, COMPACT_PAGE_SIZE, queryCatalog, readFilters, safeReturnUrl, suggestProducts } from "../src/data/catalog-query.js";
import { parseSelection, rememberSelection, restoreSelection, saveSelection, SELECTION_KEY } from "../src/data/selection.js";
import { createSelectionWhatsAppLinks, createWhatsAppUrl } from "../src/site.js";
import { storefrontProducts } from "../src/data/products.js";
import { productDisplayName } from "../src/data/product-names.js";

const fixtures = [
  { id: "ALE-0001", brand: "Lattafa", name: "Khamrah", category: "PERFUMES" },
  { id: "ALE-0002", brand: "Lattafa", name: "Khamrah Qahwa", category: "PERFUMES" },
  { id: "ALE-0003", brand: "Afnan", name: "9 PM", category: "PERFUMES" },
  { id: "ALE-0004", brand: "Victoria", name: "Pear Glacé", category: "BODY_MISTS" },
];
// A legitimate publication can remove or rename any of these search examples.
const publishedProducts = storefrontProducts([
  ["ALE-0140", "Lattafa", "Badee Al Oud Sublime"],
  ["ALE-0048", "Armaf", "Club de Nuit Untold"],
  ["ALE-0556", "Armaf", "CLUB DE NUIT INTENSO FUEGO"],
  ["ALE-0552", "Xerjoff", "ERBA PURA"],
  ["ALE-0273", "Victoria’s Secret", "Pear Glacé", "BODY_MISTS"],
  ["ALE-0027", "Al Haramain", "L’AVENTURE FEM", "PERFUMES", "ROSA"],
  ["ALE-0131", "Lattafa", "Asad", "PERFUMES", "NEGRO"],
  ["ALE-0029", "Al Haramain", "L’Aventure Rose", "PERFUMES", "", false],
  ["ALE-0301", "Prueba", "Oculto", "PERFUMES", "", false],
].map(([id, brand, name, category = "PERFUMES", color = "", publish = true]) => ({ id, image: id, brand, name, category, color, publish })));
const search = (query) => queryCatalog(fixtures, { ...defaultFilters, query, order: "relevancia" }).items.map((item) => item.id);

test("search recognizes accents, reversed words, compact names and catalog IDs", () => {
  assert.deepEqual(search("khamrah lattafa"), ["ALE-0001", "ALE-0002"]);
  assert.deepEqual(search("lattafa khamrah"), search("khamrah lattafa"));
  assert.deepEqual(search("9pm"), ["ALE-0003"]);
  assert.deepEqual(search("9 pm"), search("9pm"));
  assert.deepEqual(search("pear glace"), ["ALE-0004"]);
  assert.deepEqual(search("ALE-0001"), ["ALE-0001"]);
  assert.deepEqual(search("inexistente"), []);
});
test("AM and PM stay with the number across spaces and punctuation, including brand searches", () => {
  const products = [
    { id: "ALE-0003", brand: "Afnan", name: "9 AM Pink" },
    { id: "ALE-0001", brand: "Afnan", name: "9 AM" },
    { id: "ALE-0005", brand: "Afnan", name: "9 PM Rebel" },
    { id: "ALE-0004", brand: "Afnan", name: "9 PM" },
    { id: "ALE-0019", brand: "Test", name: "Shampoo" },
  ];
  const ids = (query) => queryCatalog(products, { ...defaultFilters, query, order: "relevancia" }).items.map(({ id }) => id);
  for (const query of ["9am", "9 AM", "9 a.m.", "Afnan 9 A. M."]) {
    assert.deepEqual(ids(query), ["ALE-0001", "ALE-0003"], query);
  }
  for (const query of ["9pm", "9 PM", "9 p.m.", "9P.M. Afnan"]) {
    assert.deepEqual(ids(query), ["ALE-0004", "ALE-0005"], query);
  }
  for (const query of ["9pm rebbel", "9 P.M. rebbel", "pm rebbel", "9 rebbel"]) {
    assert.deepEqual(suggestProducts(products, { ...defaultFilters, query }).map(({ id }) => id), ["ALE-0005"], query);
  }
  assert.deepEqual(ids("Shampoo ALE-0019"), ["ALE-0019"]);
});
test("exact product names rank ahead of partial matches", () => {
  assert.equal(queryCatalog([...fixtures].reverse(), { ...defaultFilters, query: "khamrah", order: "relevancia" }).items[0].id, "ALE-0001");
  const afnan = [
    { id: "ALE-0003", brand: "Afnan", name: "9 AM Pink" },
    { id: "ALE-0001", brand: "Afnan", name: "9 AM" },
  ];
  assert.equal(queryCatalog(afnan, { ...defaultFilters, query: "9am", order: "relevancia" }).items[0].id, "ALE-0001");
});

test("brand and name rank together without matching across the product ID", () => {
  const products = [
    { id: "ALE-0178", brand: "Lattafa", name: "Mayar" },
    { id: "ALE-0201", brand: "Lattafa", name: "Yara" },
    { id: "ALE-0042", brand: "Armaf", name: "Club de Nuit Lionheart Woman" },
    { id: "ALE-0050", brand: "Armaf", name: "Club de Nuit Woman" },
  ];
  const ids = (query) => queryCatalog(products, { ...defaultFilters, query, order: "relevancia" }).items.map((item) => item.id);
  assert.deepEqual(ids("Lattafa Yara"), ["ALE-0201"]);
  assert.deepEqual(ids("Mayar ALE0178"), ["ALE-0178"]);
  assert.equal(ids("Armaf Club de Nuit Woman")[0], "ALE-0050");
  assert.equal(ids("Club de Nuit Woman Armaf")[0], "ALE-0050");
});

test("a compact brand and product prefix still works while typing or adding a color", () => {
  assert.deepEqual(search("lattafakham"), ["ALE-0001", "ALE-0002"]);
  assert.deepEqual(search("afnan9"), ["ALE-0003"]);
  const variants = [
    { id: "ALE-0201", brand: "Lattafa", name: "Yara", color: "Rosa" },
    { id: "ALE-0202", brand: "Lattafa", name: "Yara Tous", color: "Naranja" },
    { id: "ALE-0178", brand: "Lattafa", name: "Mayar", color: "Rosa" },
  ];
  const ids = (query) => queryCatalog(variants, { ...defaultFilters, query, order: "relevancia" }).items.map(({ id }) => id);
  assert.deepEqual(ids("lattafayara"), ["ALE-0201", "ALE-0202"]);
  assert.deepEqual(ids("lattafayara rosa"), ["ALE-0201"]);
  assert.deepEqual(ids("lattafayara naranja"), ["ALE-0202"]);
  const mist = { id: "ALE-0269", brand: "Victoria’s Secret", name: "Bare Vanilla", category: "BODY_MISTS" };
  for (const query of ["Victoria’sSecretBar", "Victoria's SecretBare", "victorias secretbare"]) {
    assert.deepEqual(queryCatalog([mist], { ...defaultFilters, query }).items, [mist], query);
  }
});

test("Body splash qualifies searches without changing names or matching unrelated fragments", () => {
  assert.deepEqual(search("body splash"), ["ALE-0004"]);
  assert.deepEqual(search("body splash pear glace"), ["ALE-0004"]);
  assert.deepEqual(search("glace victoria bodysplash"), ["ALE-0004"]);
  assert.deepEqual(search("las"), []);
  assert.equal(queryCatalog(fixtures, { ...defaultFilters, query: "body splash", category: "PERFUMES" }).total, 0);
  assert.equal(suggestProducts(fixtures, { ...defaultFilters, query: "body splash pear glce" })[0]?.name, "Pear Glacé");
});

test("verified master names find the same item without changing its title or WhatsApp inquiry", () => {
  const examples = [
    ["ALE-0003", "Afnan", "9 AM Pink", "9AM POUR FEMME"],
    ["ALE-0225", "Maison Alhambra", "Salvo", "SALVO EDP"],
    ["ALE-0269", "Victoria’s Secret", "Bare Vanilla", "BODY SPLASH BARE VAINILLA"],
    ["ALE-0277", "Victoria’s Secret", "Strawberries & Champagne", "BODY SPLASH STRAWBERRY/CHAMP"],
    ["ALE-0278", "Victoria’s Secret", "Temptation", "BODY SPLASH TEMPLATION"],
    ["ALE-0364", "Bharara", "Bharara Pharaoh Ramesses I", "BHARARA FARAOM RAMSES I"],
  ];
  for (const [id, brand, name, query] of examples) {
    const product = { id, brand, name, category: query.startsWith("BODY SPLASH") ? "BODY_MISTS" : "PERFUMES" };
    const filters = { ...defaultFilters, query, order: "relevancia" };
    const result = queryCatalog([product, { ...product, name: "Otro" }, { ...product, brand: "Otra" }], filters);
    assert.deepEqual(result.items, [product], query);
    assert.equal(productDisplayName(product), name);
    assert.equal(new URL(createWhatsAppUrl(product)).searchParams.get("text"), `Hola, quería consultar por ${name}.`);
  }
});

test("published fragrance families are searchable by their full name or abbreviation", () => {
  const examples = [
    ["bao sublime", "badee al oud sublime", "ALE-0140"],
    ["cdn untold", "club de nuit untold", "ALE-0048"],
    ["cdn intenso fuego", "club de nuit intenso fuego", "ALE-0556"],
  ];
  for (const [abbreviated, full, id] of examples) {
    for (const query of [abbreviated, full]) {
      const filters = { ...defaultFilters, query, order: "relevancia" };
      assert.equal(queryCatalog(publishedProducts, filters).items[0]?.id, id);
      assert.deepEqual(readFilters(catalogUrl(filters).split("?")[1], publishedProducts), filters);
    }
  }
  assert.equal(suggestProducts(publishedProducts, { ...defaultFilters, query: "armaf cdn untol" })[0]?.id, "ALE-0048");
  assert.equal(queryCatalog(publishedProducts, { ...defaultFilters, query: "cdn untold", brand: "Lattafa" }).total, 0);
});

test("public name expansion is limited to a leading abbreviation and its own brand", () => {
  const bao = { ...fixtures[0], name: "bao Sublime" };
  const cdn = { ...fixtures[1], name: "CDN Intenso Fuego", brand: "Armaf" };
  const otherBAO = { ...fixtures[2], name: "BAO Sublime" };
  const otherCDN = { ...fixtures[3], name: "CDN Intenso Fuego" };
  assert.equal(productDisplayName(bao), "Badee Al Oud Sublime");
  assert.equal(productDisplayName(cdn), "Club de Nuit Intenso Fuego");
  assert.equal(productDisplayName(otherBAO), otherBAO.name);
  assert.equal(productDisplayName(otherCDN), otherCDN.name);
  assert.equal(productDisplayName({ ...cdn, name: "Edition CDN" }), "Edition CDN");
  assert.equal(queryCatalog([otherBAO, otherCDN], { ...defaultFilters, query: "badee al oud sublime" }).total, 0);
  assert.equal(queryCatalog([otherBAO, otherCDN], { ...defaultFilters, query: "club de nuit intenso fuego" }).total, 0);
  assert.equal(new URL(createWhatsAppUrl(cdn)).searchParams.get("text"), "Hola, quería consultar por CDN Intenso Fuego.");
});
test("active searches display recorded references regardless of the match field", () => {
  const products = [
    { ...fixtures[0], olfactoryReference: "Erba Pura de Xerjoff" },
    { ...fixtures[1], name: "Erba Pura Edition", olfactoryReference: "Otra referencia" },
    { ...fixtures[2], name: "Erba Pura" },
  ];
  const result = queryCatalog(products, { ...defaultFilters, query: "erba pura", order: "relevancia" });
  assert.deepEqual(result.items.map((product) => product.id), ["ALE-0003", "ALE-0002", "ALE-0001"]);
  assert.equal(result.showReferences, true);
  assert.equal(queryCatalog(products, { ...defaultFilters, query: "lattafa xerjoff", order: "relevancia" }).showReferences, true);
  assert.equal(queryCatalog(products, { ...defaultFilters, query: "khamrah", order: "relevancia" }).showReferences, true);
  assert.equal(queryCatalog(products, defaultFilters).showReferences, false);
  assert.equal(queryCatalog(products, { ...defaultFilters, query: " - " }).showReferences, false);
});
test("reference searches tolerate accents and compact text while preserving filters and explicit order", () => {
  const products = [
    { ...fixtures[0], olfactoryReference: "Érba Pura de Xerjoff" },
    { ...fixtures[2], olfactoryReference: "Erba Pura de Xerjoff" },
    fixtures[3],
  ];
  const original = structuredClone(products);
  const filters = { ...defaultFilters, query: "erbapura", order: "relevancia" };
  assert.equal(queryCatalog(products, filters).total, 2);
  assert.deepEqual(queryCatalog(products, { ...filters, brand: "Lattafa" }).items.map((product) => product.id), ["ALE-0001"]);
  assert.equal(queryCatalog(products, { ...filters, category: "BODY_MISTS" }).total, 0);
  assert.deepEqual(queryCatalog(products, { ...filters, order: "nombre" }).items.map((product) => product.id), ["ALE-0003", "ALE-0001"]);
  assert.deepEqual(products, original);
});
test("reference display is enabled on every search results page", () => {
  const products = Array.from({ length: 30 }, (_, i) => ({ ...fixtures[0], id: `ALE-${String(i + 1).padStart(4, "0")}`, name: `Product ${i + 1}`, olfactoryReference: "Erba Pura de Xerjoff" }));
  const filters = { ...defaultFilters, query: "erba pura", order: "relevancia" };
  const first = queryCatalog(products, filters);
  const second = queryCatalog(products, { ...filters, page: 2 });
  assert.equal(first.total, 30);
  assert.equal(first.items.length, 25);
  assert.equal(second.items.length, 5);
  assert.equal(first.showReferences, true);
  assert.equal(second.showReferences, true);
  assert.ok(second.items.every((item) => !first.items.some(({ id }) => id === item.id)));
});
test("search finds the full credited name while the matching source reference is published", () => {
  const product = {
    id: "ALE-0559",
    brand: "Lattafa",
    name: "Whipped Pleasure",
    olfactoryReference: "La Nariz detrás de esta fragrancia es Nisrine Bouazzaoui",
  };
  const filters = { ...defaultFilters, query: "nisrine grillie" };
  assert.deepEqual(queryCatalog([product], filters).items, [product]);
  assert.deepEqual(queryCatalog([{ ...product, olfactoryReference: "Otra referencia" }], filters).items, []);
});
test("typo recovery suggests only real products within the selected filters", () => {
  assert.equal(suggestProducts(fixtures, { ...defaultFilters, query: "khmrah lattafa" })[0].id, "ALE-0001");
  assert.deepEqual(suggestProducts(fixtures, { ...defaultFilters, query: "khmrah", category: "BODY_MISTS" }), []);
  assert.deepEqual(suggestProducts(fixtures, { ...defaultFilters, query: "unknown" }), []);
});
test("category and brand filters intersect without mutating the source", () => {
  const original = structuredClone(fixtures);
  assert.equal(queryCatalog(fixtures, { ...defaultFilters, category: "BODY_MISTS", brand: "Lattafa" }).total, 0);
  assert.deepEqual(fixtures, original);
});
test("pagination replaces batches and clamps stale page numbers", () => {
  const products = Array.from({ length: 53 }, (_, i) => ({ ...fixtures[0], id: `ALE-${String(i + 1).padStart(4, "0")}`, name: `Product ${i + 1}` }));
  const first = queryCatalog(products, defaultFilters);
  const second = queryCatalog(products, { ...defaultFilters, page: 2 });
  const last = queryCatalog(products, { ...defaultFilters, page: 999 });
  assert.equal(first.items.length, 25);
  assert.equal(second.items.length, 25);
  assert.ok(second.items.every((item) => !first.items.some((other) => other.id === item.id)));
  assert.equal(last.page, 3);
  assert.equal(last.items.length, 3);
});
test("two- and four-column grids fit 24 items and keep every filtered result across pages", () => {
  const products = Array.from({ length: 49 }, (_, i) => ({ ...fixtures[0], id: `ALE-${String(i + 1).padStart(4, "0")}` }));
  const catalog = [...products, { ...fixtures[3], id: "ALE-0050" }];
  const filters = { ...defaultFilters, brand: "Lattafa" };
  const first = queryCatalog(catalog, filters, COMPACT_PAGE_SIZE);
  const second = queryCatalog(catalog, { ...filters, page: 2 }, COMPACT_PAGE_SIZE);
  const last = queryCatalog(catalog, { ...filters, page: 999 }, COMPACT_PAGE_SIZE);
  assert.equal(first.pages, 3);
  assert.equal(last.page, 3);
  assert.deepEqual([first.items.length, second.items.length, last.items.length], [24, 24, 1]);
  assert.deepEqual([...first.items, ...second.items, ...last.items], products);
  assert.equal(queryCatalog(catalog, filters).pages, 2);
});
test("URL state round trips, rejects invalid values and preserves explicit sorting", () => {
  const filters = { ...defaultFilters, query: "khamrah lattafa", category: "PERFUMES", brand: "Lattafa", order: "nombre", page: 2 };
  assert.deepEqual(readFilters(catalogUrl(filters).split("?")[1], fixtures), filters);
  assert.deepEqual(readFilters("?categoria=bad&marca=bad&orden=bad&pagina=-4", fixtures), defaultFilters);
  assert.equal(readFilters("?categoria=BODY_MISTS&marca=Lattafa", fixtures).brand, "");
  assert.equal(readFilters("?q=9pm", fixtures).order, "relevancia");
  assert.equal(readFilters("?pagina=Infinity", fixtures).page, 1);
});
test("saved brand filters use the current label across capitalization and apostrophe changes", () => {
  const filters = readFilters("?marca=XERJOFF", publishedProducts);
  assert.equal(filters.brand, "Xerjoff");
  assert.deepEqual(queryCatalog(publishedProducts, filters).items.map(({ id }) => id), ["ALE-0552"]);

  const bodyMists = readFilters("?categoria=BODY_MISTS&marca=Victoria%27s+Secret", publishedProducts);
  assert.equal(bodyMists.brand, "Victoria’s Secret");
  assert.ok(queryCatalog(publishedProducts, bodyMists).items.length > 0);
});

test("return links only allow internal catalog or selection routes", () => {
  for (const unsafe of ["https://evil.test/catalogo", "//evil.test/catalogo", "javascript:alert(1)", "/other", "\\\\evil.test/catalogo"]) assert.equal(safeReturnUrl(unsafe), "/catalogo");
  assert.equal(safeReturnUrl("/catalogo?marca=Lattafa&pagina=2"), "/catalogo?marca=Lattafa&pagina=2");
  assert.equal(safeReturnUrl("/seleccion"), "/seleccion");
});
test("saved selections tolerate corrupt data and retain unknown valid IDs", () => {
  assert.deepEqual(parseSelection("broken"), []);
  assert.deepEqual(parseSelection('{"id":"ALE-0001"}'), []);
  assert.deepEqual(parseSelection('["ALE-0001","ALE-0001",3,"bad","ALE-9999"]'), ["ALE-0001", "ALE-9999"]);
});
test("blocked selection writes recover the latest list instead of readable stale storage", () => {
  const browser = {
    localStorage: {
      getItem: () => '["ALE-0001"]',
      setItem: () => { throw new Error("Storage blocked"); },
    },
    history: {
      state: { filter: "Lattafa" },
      replaceState(state) { this.state = state; },
    },
  };
  const selected = ["ALE-0001", "ALE-0002"];
  assert.equal(saveSelection(selected, browser), false);
  assert.deepEqual(restoreSelection(browser), { ids: selected, persistent: false });
  assert.equal(browser.history.state.filter, "Lattafa");

  // Traversing an older entry must retain the current list before a reload.
  browser.history.state = { [SELECTION_KEY]: ["ALE-0001"], page: 2 };
  assert.equal(rememberSelection(selected, false, browser), true);
  assert.deepEqual(restoreSelection(browser).ids, selected);
  assert.equal(browser.history.state.page, 2);
});
test("selection history recovery works when storage reads are blocked and clears after a successful save", () => {
  let stored = null;
  const browser = {
    get localStorage() { throw new Error("Storage blocked"); },
    history: {
      state: null,
      replaceState(state) { this.state = state; },
    },
  };
  assert.deepEqual(restoreSelection(browser), { ids: [], persistent: false });
  assert.equal(saveSelection(["ALE-9999"], browser), false);
  assert.deepEqual(restoreSelection(browser), { ids: ["ALE-9999"], persistent: false });

  const writable = {
    localStorage: { getItem: () => stored, setItem: (key, value) => { stored = value; } },
    history: browser.history,
  };
  assert.equal(saveSelection(["ALE-0002"], writable), true);
  assert.equal(Object.hasOwn(writable.history.state, SELECTION_KEY), false);
  assert.deepEqual(restoreSelection(writable), { ids: ["ALE-0002"], persistent: true });
});
test("unavailable history never prevents selection persistence or causes a thrown storage failure", () => {
  let stored = null;
  const browser = {
    localStorage: { getItem: () => stored, setItem: (key, value) => { stored = value; } },
    get history() { throw new Error("History blocked"); },
  };
  assert.equal(saveSelection(["ALE-0001"], browser), true);
  assert.deepEqual(restoreSelection(browser), { ids: ["ALE-0001"], persistent: true });
  Object.defineProperty(browser, "localStorage", { get() { throw new Error("Storage blocked"); } });
  assert.equal(saveSelection(["ALE-0002"], browser), false);
  assert.deepEqual(restoreSelection(browser), { ids: [], persistent: false });
});
test("WhatsApp product inquiries use only the product name and never the internal code", () => {
  const product = { ...fixtures[0], name: "Éclat & Rosa" };
  const link = new URL(createWhatsAppUrl(product));
  assert.equal(link.searchParams.get("text"), "Hola, quería consultar por Éclat & Rosa.");
  assert.doesNotMatch(link.searchParams.get("text"), /ALE-\d{4}/);
  assert.match(new URL(createWhatsAppUrl()).searchParams.get("text"), /productos de Aleatur/);
});
test("WhatsApp selection includes the brand once and preserves the published product name", () => {
  const products = [
    { brand: "Xerjoff", name: "ERBA PURA" },
    { brand: "Bharara", name: "Bharara King" },
    { brand: "Victoria’s Secret", name: "Pear Glacé — VICTORIAS SECRET" },
    { brand: "Maison Alhambra", name: "Ámbar Maison-Alhámbrá" },
    { brand: "Rave", name: "Gravel" },
  ];
  const [link] = createSelectionWhatsAppLinks(products);
  assert.deepEqual(new URL(link.url).searchParams.get("text").split("\n").slice(1), [
    "• Xerjoff — ERBA PURA", "• Bharara King", "• Pear Glacé — VICTORIAS SECRET", "• Ámbar Maison-Alhámbrá", "• Rave — Gravel",
  ]);
});
test("WhatsApp batches include each chosen product without codes and bound message URLs", () => {
  assert.deepEqual(createSelectionWhatsAppLinks([]), []);
  const products = Array.from({ length: 80 }, (_, i) => ({ ...fixtures[0], id: `ALE-${String(i + 1).padStart(4, "0")}`, name: `Perfume de prueba ${i + 1}` }));
  const links = createSelectionWhatsAppLinks(products);
  assert.ok(links.length > 1);
  assert.ok(links.every((link) => link.url.length <= 1800));
  assert.equal(links.reduce((sum, link) => sum + link.count, 0), products.length);
  const messages = links.map((link) => new URL(link.url).searchParams.get("text")).join("\n");
  const lines = messages.split("\n").filter((line) => line.startsWith("• "));
  assert.deepEqual(lines, products.map((product) => `• ${product.brand} — ${product.name}`));
  assert.doesNotMatch(messages, /ALE-\d{4}/);
  const [longName] = createSelectionWhatsAppLinks([{ ...fixtures[0], name: "🌿".repeat(3000) }]);
  assert.ok(longName.url.length <= 1800);
  assert.match(new URL(longName.url).searchParams.get("text"), /\n• Lattafa — 🌿+…$/u);
  assert.doesNotMatch(new URL(longName.url).searchParams.get("text"), /ALE-\d{4}/);
});


test("Tubbees names do not repeat the brand and their links, search and audience are unchanged", () => {
  const expected = new Map([
    ["ALE-0392", "BUBBLE GUM"], ["ALE-0393", "CANDY POP"],
    ["ALE-0394", "CHERRY LUXE"], ["ALE-0395", "COOKIES Y CREAM"],
    ["ALE-0396", "UNICORN VAINILLA"],
  ]);
  const items = storefrontProducts([...expected].map(([id, name]) => ({
    id, image: id, brand: "Tubbees", name: "TUBBEES " + name, category: "INFANTIL", audience: "Kids", publish: true,
  })));
  assert.equal(items.length, expected.size);
  for (const product of items) {
    assert.doesNotMatch(product.name, /^tubbees\s+/i);
    assert.equal(product.category, "INFANTIL");
    assert.equal(product.audience, "Kids");
    if (expected.has(product.id)) assert.equal(product.name, expected.get(product.id));
  }
  assert.equal(queryCatalog(items, {
    ...defaultFilters, query: "Tubbees Cherry Luxe", order: "relevancia",
  }).items[0]?.id, "ALE-0394");
});

test("catalog searches by master color without displaying it in the product name", () => {
  const filters = (query) => ({ ...defaultFilters, query, order: "relevancia" });
  for (const [query, id, title] of [
    ["Al Haramain rosa", "ALE-0027", "L’AVENTURE FEM"],
    ["aventurE fem rÓsa", "ALE-0027", "L’AVENTURE FEM"],
    ["asad negro", "ALE-0131", "Asad"],
  ]) {
    const result = queryCatalog(publishedProducts, filters(query)).items.find((item) => item.id === id);
    assert.ok(result, query);
    assert.equal(productDisplayName(result), title);
  }
  assert.equal(queryCatalog([{ ...fixtures[0], color: "  DUPE " }], filters("khamrah dupe")).total, 0);
  assert.equal(queryCatalog(publishedProducts, filters("L’Aventure Rose")).items.some(({ id }) => id === "ALE-0029"), false);
  assert.equal(publishedProducts.some(({ id }) => id === "ALE-0301"), false);
  assert.equal(productDisplayName({ ...fixtures[0], name: "Khamrah (Negro)", color: "NEGRO" }), "Khamrah");
  assert.equal(productDisplayName({ ...fixtures[0], name: "Khamrah (Reloj)", color: "NEGRO" }), "Khamrah (Reloj)");
});

test("set family and former labels stay discoverable without changing titles", () => {
  const entries = [
    { id: "ALE-0584", brand: "Lattafa", name: "SET BADEE AL OUD NOBLE BLUSH", category: "GIFT SET" },
    { id: "ALE-0578", brand: "Armaf", name: "SET CLUB DE NUIT", category: "GIFT SET" },
    { id: "ALE-0258", brand: "Rave", name: "RAVE NOW", category: "PERFUMES" },
    { id: "ALE-0259", brand: "Rave", name: "RAVE NOW WHITE", category: "PERFUMES" },
    { id: "ALE-0202", brand: "Lattafa", name: "YARA TOUS", color: "AMARILLO", category: "PERFUMES" },
  ];
  for (const [query, id] of [["set bao noble", "ALE-0584"], ["set cdn", "ALE-0578"], ["rave now black", "ALE-0258"], ["yara naranja", "ALE-0202"], ["yara amarillo", "ALE-0202"]]) {
    assert.deepEqual(queryCatalog(entries, { ...defaultFilters, query }).items.map(p => p.id), [id]);
  }
  assert.equal(productDisplayName(entries[0]), "SET BADEE AL OUD NOBLE BLUSH");
  assert.equal(productDisplayName(entries[2]), "RAVE NOW");
  assert.equal(productDisplayName({ ...entries[0], name: "SET BAO NOBLE BLUSH" }), "SET Badee Al Oud NOBLE BLUSH");
  assert.equal(queryCatalog([{ ...entries[2], name: "RAVE NOW SPECIAL" }], { ...defaultFilters, query: "rave now black" }).total, 0);
});

test("normalized L’Aventure names and Yara still rank for their previous names", () => {
  const entries = storefrontProducts([
    ["ALE-0026", "Al Haramain", "L’AVENTURE CIEL", "CELESTE"],
    ["ALE-0027", "Al Haramain", "L’AVENTURE FEMME", "DORADO"],
    ["ALE-0028", "Al Haramain", "L’AVENTURE INTENSE", "GRIS"],
    ["ALE-0178", "Lattafa", "MAYAR", "ROSA"],
    ["ALE-0201", "Lattafa", "YARA", "ROSA"],
  ].map(([id, brand, name, color]) => ({ id, brand, name, color, category: "PERFUMES", publish: true, image: id })));
  for (const [query, id, title] of [
    ["L’Aventure Ciel masc", "ALE-0026", "L’AVENTURE CIEL"],
    ["Al Haramain celeste", "ALE-0026", "L’AVENTURE CIEL"],
    ["Al Haramain L’Aventure Femme", "ALE-0027", "L’AVENTURE FEMME"],
    ["Al Haramain L\u0027Aventure Fem", "ALE-0027", "L’AVENTURE FEMME"],
    ["L’Aventure Intense Mas", "ALE-0028", "L’AVENTURE INTENSE"],
    ["Lattafa Yara rosa", "ALE-0201", "YARA"],
  ]) {
    const first = queryCatalog(entries, { ...defaultFilters, query, order: "relevancia" }).items[0];
    assert.equal(first?.id, id, query);
    assert.equal(productDisplayName(first), title);
  }
});
