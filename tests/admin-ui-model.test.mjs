import assert from "node:assert/strict";
import test from "node:test";
import { canRetryRelease, effectiveProducts, emptyDraft, filterProducts, releaseNeedsRecovery, releaseRunning, updateProduct } from "../src/admin/model.js";

const perfume = (id, values = {}) => ({ id, brand: "Aleatur", name: id, category: "PERFUMES", publish: true, image: id, ...values });

test("retry is limited to the current draft and keeps durable failures separate from running jobs", () => {
  const failure = { version: 6, status: "failed", phase: "validating" };
  assert.equal(canRetryRelease(failure, 5), false);
  assert.equal(canRetryRelease(failure, 6), true);
  assert.equal(releaseNeedsRecovery(failure), false);
  for (const phase of ["syncing", "deploying", "verifying"]) {
    const release = { ...failure, phase };
    assert.equal(releaseNeedsRecovery(release), true);
    assert.equal(releaseRunning(release), false);
    const running = { ...release, status: phase, updatedAt: new Date(0).toISOString() };
    assert.equal(releaseNeedsRecovery(running), false);
    assert.equal(canRetryRelease(running, 6, 599999), false);
    assert.equal(canRetryRelease(running, 6, 600000), true);
  }
  assert.equal(canRetryRelease({ ...failure, status: "complete" }, 6), false);
});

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


test("admin catalog keeps abbreviation and previous name searches after normalization", () => {
  const entries = [
    { id: "ALE-0553", brand: "Armaf", name: "CLUB DE NUIT PRIVATE KEY TO MY SOUL", publish: true },
    { id: "ALE-0584", brand: "Lattafa", name: "SET BADEE AL OUD NOBLE BLUSH", publish: true },
    { id: "ALE-0258", brand: "Rave", name: "RAVE NOW", publish: true },
    { id: "ALE-0259", brand: "Rave", name: "RAVE NOW WHITE", publish: true },
  ];
  for (const [query, id] of [["cdn my soul", "ALE-0553"], ["set bao noble", "ALE-0584"], ["rave now black", "ALE-0258"]]) {
    assert.deepEqual(filterProducts(entries, { query }, entries, emptyDraft()).map(p => p.id), [id]);
  }
});

test("admin finds former product names and accepts either apostrophe", () => {
  const entries = [
    perfume("ALE-0026", { brand: "Al Haramain", name: "L’AVENTURE CIEL" }),
    perfume("ALE-0027", { brand: "Al Haramain", name: "L’AVENTURE FEMME" }),
    perfume("ALE-0028", { brand: "Al Haramain", name: "L’AVENTURE INTENSE" }),
    perfume("ALE-0201", { brand: "Lattafa", name: "YARA" }),
  ];
  for (const [query, id] of [
    ["L\u0027AVENTURE CIEL MASC", "ALE-0026"],
    ["L\u0027AVENTURE FEMME", "ALE-0027"],
    ["L’AVENTURE INTENSE MAS", "ALE-0028"],
    ["Lattafa Yara Rosa", "ALE-0201"],
  ]) assert.deepEqual(filterProducts(entries, { query }, entries, emptyDraft()).map(p => p.id), [id]);
});
