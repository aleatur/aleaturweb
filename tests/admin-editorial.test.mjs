import assert from "node:assert/strict";
import test from "node:test";
import { applyEditorialPlan, editorialPlan, editorialToken, selectEditorialPlan } from "../server/admin/editorial.mjs";
import { validateReleaseJob } from "../scripts/admin-release.mjs";

const id = "ALE-0001";
const product = { id, name: "Original", brand: "Brand", publish: true, category: "INFANTIL", priority: 3, image: id, notes: "Anterior", description: "Manual" };
const sheet = { id, masterCategory: "Perfume", volume: " 100 ", audience: "Unisex", olfactoryFamily: "Floral", olfactoryReference: "Referencia", notes: " " };

test("Sheet updates exact published IDs without overwriting visibility or other details", () => {
  const second = { ...product, id: "ALE-0002", image: "ALE-0002", priority: null };
  const hidden = { ...product, id: "ALE-0003", publish: false };
  const missing = { ...product, id: "ALE-0004", image: "ALE-0004" };
  const catalog = [product, second, hidden, missing];
  const rows = [sheet, { ...sheet, id: second.id, masterCategory: "Gift Set" }, { ...sheet, id: hidden.id }];
  const plan = editorialPlan(catalog, rows);
  assert.equal(plan.changes.length, 1);
  assert.equal(plan.token, editorialToken(JSON.parse(JSON.stringify(plan.changes))));
  assert.notEqual(plan.token, editorialPlan(catalog, [{ ...sheet, volume: "90 ml" }]).token);
  const result = applyEditorialPlan(catalog, plan.changes);
  const { notes, ...baseline } = product;
  assert.deepEqual(result, [{ ...baseline, volume: "100 ml", audience: "Unisex", olfactoryFamily: "Floral", olfactoryReference: "Referencia" }, second, hidden, missing]);
  assert.deepEqual(editorialPlan(result, rows).changes, []);
  assert.throws(() => applyEditorialPlan([{ ...product, notes: "Changed" }], plan.changes), { status: 409 });
  assert.throws(() => applyEditorialPlan([product], [{ id, fields: [{ key: "publish", before: "true", after: "" }] }]), { status: 409 });
  assert.throws(() => editorialPlan([product], [{ ...sheet, volume: "100 x 2" }]), { status: 409 });
});

test("verified Atlas Canyon override doesn't fill cleared fields or hide later Sheet edits", () => {
  const atlas = { ...product, id: "ALE-0408", image: "ALE-0408", audience: "Unisex" };
  const source = { ...sheet, id: atlas.id, audience: "Hombre" };
  const planned = editorialPlan([atlas], [source]);
  assert.ok(!planned.changes[0].fields.some((field) => field.key === "audience"));
  for (const audience of ["", "Mujer"]) {
    const update = editorialPlan([atlas], [{ ...source, audience }]);
    assert.equal(applyEditorialPlan([atlas], update.changes)[0].audience, audience || undefined);
  }
});

test("selected Sheet review ignores unselected changes and preserves their latest catalog values", () => {
  const second = { ...product, id: "ALE-0002", image: "ALE-0002" };
  const rows = [sheet, { ...sheet, id: second.id }];
  const review = editorialPlan([product, second], rows);
  const selected = [review.changes[0]].map((change) => ({ id: change.id, token: editorialToken([change]) }));
  const updatedSecond = { ...second, notes: "Cambio simultáneo", description: "Descripción actualizada" };
  const latest = [product, updatedSecond];
  const freshRows = [sheet, { ...rows[1], volume: "dato a revisar" }];
  const frozen = selectEditorialPlan(latest, freshRows, selected);
  assert.deepEqual(frozen.changes, [review.changes[0]]);
  assert.equal(applyEditorialPlan(latest, frozen.changes)[1], updatedSecond);
  assert.equal(review.changes[0].brand, product.brand);
});

test("selection rejects stale values, newly hidden or removed products and malformed requests", () => {
  const review = editorialPlan([product], [sheet]);
  const selected = [{ id, token: editorialToken(review.changes) }];
  assert.deepEqual(selectEditorialPlan([product], [sheet], selected), review);
  for (const items of [[], null, [...selected, ...selected], [{ id }], [{ id: "ALE-9999", token: "x" }]]) {
    assert.throws(() => selectEditorialPlan([product], [sheet], items), { status: 400 });
  }
  for (const [catalog, rows] of [
    [[product], [{ ...sheet, notes: "Revisión posterior" }]],
    [[{ ...product, notes: "Modificado en la web" }], [sheet]],
    [[{ ...product, publish: false }], [sheet]],
    [[], [sheet]],
    [[product], []],
    [[product], [{ ...sheet, masterCategory: "Gift Set" }]],
  ]) assert.throws(() => selectEditorialPlan(catalog, rows, selected), { status: 409 });
  assert.throws(() => selectEditorialPlan([product], [sheet], [{ id, token: "0".repeat(64) }]), { status: 409 });
});

test("worker can revalidate older frozen editorial jobs without names or brands", () => {
  const review = editorialPlan([product], [sheet]);
  const frozen = review.changes.map(({ id: code, fields }) => ({ id: code, fields }));
  const items = frozen.map((change) => ({ id: change.id, token: editorialToken([change]) }));
  const selected = selectEditorialPlan([product], [sheet], items);
  assert.equal(selected.token, editorialToken(frozen));
  assert.deepEqual(applyEditorialPlan([product], selected.changes), applyEditorialPlan([product], frozen));
});

test("release worker refuses an editorial payload containing a draft, photos or visibility changes", () => {
  const editorial = editorialPlan([product], [sheet]).changes;
  const release = { id: "12345678-1111-4000-8000-123456789012", baseCommit: "a".repeat(40), products: [], photos: [], home: null, editorial };
  assert.equal(validateReleaseJob(release, release.id), release);
  for (const extra of [{ products: [{}] }, { photos: [{}] }, { home: {} }, { visibility: [{}] }, { editorial: [] }]) {
    assert.throws(() => validateReleaseJob({ ...release, ...extra }, release.id));
  }
});
