import assert from "node:assert/strict";
import test from "node:test";
import { applyProductChanges, DEFAULT_HOME, resolveHomeProducts, validateAdminProduct, validateHome } from "../src/data/admin-content.js";
import home from "../src/data/home.generated.json" with { type: "json" };
import { validateInventoryCoverage } from "../scripts/lib/catalog-inventory.mjs";

const product = { id: "ALE-0001", brand: "Afnan", name: "9 AM", publish: true, priority: 10, image: "ALE-0001", category: "PERFUMES" };

test("home defaults preserve the published copy and reject unsafe destinations and duplicate sections", () => {
  assert.deepEqual(validateHome(DEFAULT_HOME), DEFAULT_HOME);
  assert.deepEqual(validateHome(home), home);
  for (const buttonHref of ["javascript:alert(1)", "//example.com", "/\\example.com", "https://example.com", "/catalogo\n"]) {
    assert.throws(() => validateHome({ ...home, hero: { ...home.hero, buttonHref } }), /destino|botón/);
  }
  assert.throws(() => validateHome({ ...home, sections: ["hero", "hero", "featured", "purchase", "contact"] }), /secciones/);
  assert.throws(() => validateHome({ ...home, categories: { ...home.categories, order: ["PERFUMES"] } }), /categorías/);
});

test("private drafts can lack photos while a published product must have its own image", () => {
  const draft = { ...product, publish: false, name: "", brand: "", image: "", priority: null };
  assert.equal(validateAdminProduct(draft), draft);
  assert.throws(() => validateAdminProduct({ ...draft, name: "Nuevo", brand: "Marca" }, { published: true }), /Falta la foto/);
  assert.throws(() => validateAdminProduct({ ...product, image: "ALE-0002" }), /foto/);
  assert.throws(() => validateAdminProduct({ ...product, description: "x".repeat(1201) }), /Invalid description/);
});

test("explicit product edits preserve existing public names and publication discrepancies", () => {
  const before = { ...product, name: "9AM BLANCO", brand: "AFNAN", publish: false, priority: null, masterName: "9AM BLANCO" };
  const after = { ...before, notes: "Cítricos" };
  const result = applyProductChanges([product], [{ id: product.id, before, after }]);
  assert.deepEqual(result, [{ ...product, notes: "Cítricos" }]);
  assert.deepEqual(applyProductChanges([product], [{ id: product.id, before, after, reconcilePublish: true }]), []);
  const changedName = applyProductChanges([product], [{ id: product.id, before, after: { ...after, name: "9 AM Blanco" } }]);
  assert.equal(changedName[0].name, "9 AM Blanco");
  assert.equal(changedName[0].brand, product.brand);
  assert.ok(!Object.hasOwn(changedName[0], "masterName"));
});

test("new private drafts stay out of the public projection and hidden heroes unwind without duplicates", () => {
  const hidden = { ...product, id: "ALE-0002", publish: false, image: "", priority: null };
  assert.deepEqual(applyProductChanges([product], [{ id: hidden.id, before: null, after: hidden }]), [product]);
  const second = { ...product, id: "ALE-0002", image: "ALE-0002", priority: 20 };
  const third = { ...product, id: "ALE-0003", image: "ALE-0003", priority: 30 };
  const result = applyProductChanges([product, second, third], [{ id: product.id, before: product, after: { ...product, publish: false } }]);
  const selected = resolveHomeProducts(result);
  assert.equal(selected.hero.id, second.id);
  assert.deepEqual(selected.featured.map((item) => item.id), [third.id]);
  assert.throws(() => applyProductChanges([product], [{ id: second.id, before: null, after: { ...second, priority: 10 } }]), /prioridad distinta/);
});

test("retained image inventories cover public IDs and reject incomplete or unknown assets", () => {
  const inventory = { products: [{ id: "ALE-0001" }, { id: "ALE-0002" }] };
  const manifest = { products: [{ id: "ALE-0001" }, { id: "ALE-0002" }] };
  const availability = { "ALE-0001": [], "ALE-0002": [] };
  assert.deepEqual(validateInventoryCoverage({ catalog: [product], inventory, manifest, availability }), ["ALE-0001", "ALE-0002"]);
  assert.deepEqual(validateInventoryCoverage({ catalog: [], inventory, manifest, availability }), ["ALE-0001", "ALE-0002"]);
  assert.throws(() => validateInventoryCoverage({ catalog: [{ id: "ALE-0003" }], inventory, manifest, availability }), /missing/);
  assert.throws(() => validateInventoryCoverage({ catalog: [product], inventory, manifest: { products: [{ id: "ALE-0001" }] }, availability: { "ALE-0001": [] } }), /incomplete/);
  assert.throws(() => validateInventoryCoverage({ catalog: [product], inventory, manifest: { products: [{ id: "ALE-0003" }] }, availability: { "ALE-0003": [] } }), /Unexpected output/);
});
