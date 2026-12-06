import assert from "node:assert/strict";
import test from "node:test";
import { effectiveProducts, emptyDraft, filterProducts, releaseRunning, updateHomeSelection, updateProduct } from "../src/admin/model.js";

const perfume = (id, values = {}) => ({ id, brand: "Aleatur", name: id, category: "PERFUMES", publish: true, priority: null, image: id, ...values });

test("editing a draft preserves its original field values and explicit reconciliation", () => {
  const products = [perfume("ALE-0001", { publish: false })];
  const reconciliation = updateProduct(emptyDraft(), products, products[0], { reconcilePublish: true });
  const renamed = updateProduct(reconciliation, products, { ...products[0], name: "Ciel" });
  assert.equal(renamed.products[0].reconcilePublish, true);
  assert.equal(renamed.products[0].before, products[0]);
  const revertedName = updateProduct(renamed, products, products[0]);
  assert.equal(revertedName.products.length, 1);
  assert.equal(revertedName.products[0].reconcilePublish, true);
  const plain = updateProduct(emptyDraft(), products, { ...products[0], name: "Ciel" });
  assert.equal(updateProduct(plain, products, products[0]).products.length, 0);
});

test("home selection reorders priorities while retaining unrelated product edits", () => {
  const products = [perfume("ALE-0001", { priority: 10 }), perfume("ALE-0002", { priority: 20 }), perfume("ALE-0003", { publish: false })];
  const renamed = updateProduct(emptyDraft(), products, { ...products[0], name: "Nueva descripción" });
  const reordered = updateHomeSelection(renamed, products, ["ALE-0002", "ALE-0001"]);
  const byId = new Map(effectiveProducts(products, reordered).map((product) => [product.id, product]));
  assert.equal(byId.get("ALE-0002").priority, 10);
  assert.equal(byId.get("ALE-0001").priority, 20);
  assert.equal(byId.get("ALE-0001").name, "Nueva descripción");
  assert.throws(() => updateHomeSelection(renamed, products, ["ALE-0001", "ALE-0001"]));
  assert.throws(() => updateHomeSelection(renamed, products, ["ALE-0003"]));
});

test("new draft rows can receive photos without losing their original creation", () => {
  const newProduct = perfume("ALE-0004", { image: "", publish: false });
  const first = updateProduct(emptyDraft(), [], newProduct);
  const withPhoto = updateProduct(first, [], { ...newProduct, image: newProduct.id });
  assert.equal(withPhoto.products.length, 1);
  assert.equal(withPhoto.products[0].before, null);
  assert.equal(withPhoto.products[0].after.image, "ALE-0004");
});

test("home changes preserve a preexisting publication discrepancy", () => {
  const master = [perfume("ALE-0001", { publish: false, priority: 10 }), perfume("ALE-0002")];
  const live = [perfume("ALE-0001", { priority: 10 }), perfume("ALE-0002")];
  const draft = updateHomeSelection(emptyDraft(), master, ["ALE-0002", "ALE-0001"], live);
  const change = draft.products.find((item) => item.id === "ALE-0001");
  assert.equal(change.before.publish, false);
  assert.equal(change.after.publish, false);
  assert.equal(change.reconcilePublish, undefined);
  assert.equal(change.after.priority, 20);
});

test("catalog filters distinguish publication drift from product or photo drafts", () => {
  const products = [perfume("ALE-0001", { name: "Cítrica", publish: false }), perfume("ALE-0002"), perfume("ALE-0003")];
  const live = [products[0], products[1]];
  const draft = { ...emptyDraft(), photos: [{ id: "ALE-0003", fileId: "source-file" }] };
  assert.deepEqual(filterProducts(products, { status: "differences" }, live, draft).map((product) => product.id), ["ALE-0001", "ALE-0003"]);
  assert.deepEqual(filterProducts(products, { status: "missing-photo" }, live, draft), []);
  assert.deepEqual(filterProducts(products, { query: "citrica" }, live, draft).map((product) => product.id), ["ALE-0001"]);
  assert.equal(releaseRunning({ status: "complete" }), false);
  assert.equal(releaseRunning({ status: "verifying" }), true);
});
