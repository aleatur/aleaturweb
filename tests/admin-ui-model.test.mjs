import assert from "node:assert/strict";
import test from "node:test";
import { effectiveProducts, emptyDraft, filterProducts, releaseRunning, updateProduct } from "../src/admin/model.js";

const perfume = (id, values = {}) => ({ id, brand: "Aleatur", name: id, category: "PERFUMES", publish: true, image: id, ...values });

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

test("new draft rows can receive photos without losing their original creation", () => {
  const newProduct = perfume("ALE-0004", { image: "", publish: false });
  const first = updateProduct(emptyDraft(), [], newProduct);
  const withPhoto = updateProduct(first, [], { ...newProduct, image: newProduct.id });
  assert.equal(withPhoto.products.length, 1);
  assert.equal(withPhoto.products[0].before, null);
  assert.equal(withPhoto.products[0].after.image, "ALE-0004");
});

test("saving portada copy leaves unrelated publication differences untouched", () => {
  const products = [perfume("ALE-0001", { publish: false }), perfume("ALE-0002")];
  const staged = updateProduct(emptyDraft(), products, { ...products[1], name: "Nueva descripción" });
  const draft = { ...staged, home: { hero: { title: "Nueva portada" } } };
  assert.equal(draft.products, staged.products);
  assert.equal(effectiveProducts(products, draft).find(({ id }) => id === "ALE-0001").publish, false);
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
