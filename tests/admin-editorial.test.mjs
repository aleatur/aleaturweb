import assert from "node:assert/strict";
import test from "node:test";
import { applyEditorialPlan, editorialPlan, editorialToken, revalidateFrozenEditorialPlan, selectEditorialPlan } from "../server/admin/editorial.mjs";
import { confirmedMistNoteGroups } from "../src/data/olfactory-notes.js";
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

test("Sheet publishes concentrations and keeps body splash and Yara copy in the intended fields", () => {
  const mist = { ...product, id: "ALE-0267", image: "ALE-0267", category: "BODY_MISTS" };
  const yara = { ...product, id: "ALE-0200", image: "ALE-0200", category: "PERFUMES" };
  const capillary = { ...product, id: "ALE-0107", image: "ALE-0107", category: "CUIDADO_CAPILAR" };
  const rows = [
    { ...sheet, concentration: "Eau de Toilette" },
    { ...sheet, id: mist.id, masterCategory: "Fragrance Mist", volume: "250", concentration: "Body Mist", notes: "Salida: Cereza Corazón: Rosa Fondo: No confirmado" },
    { ...sheet, id: yara.id, masterCategory: "Gift Set", storeCategory: "GIFT SET", olfactoryFamily: "Set de viaje", olfactoryReference: "Ideal para regalar.", notes: "Incluye: • Rosa • Candy", presentation: "4 × 25 ml", concentration: "Eau de Parfum" },
    { ...sheet, id: capillary.id, masterCategory: "Mascarilla capilar", concentration: "N/A" },
  ];
  const catalog = [product, mist, yara, capillary];
  const next = applyEditorialPlan(catalog, editorialPlan(catalog, rows).changes);
  assert.equal(next[0].concentration, "Eau de Toilette");
  assert.equal(next[1].volume, "250 ml");
  assert.equal(next[1].olfactoryReference, "Referencia");
  assert.equal(next[1].notes, rows[1].notes);
  assert.equal(next[1].concentration, undefined);
  assert.equal(next[2].category, "GIFT SET");
  assert.equal(next[2].volume, "100 ml");
  assert.equal(next[2].presentation, undefined);
  assert.equal(next[2].concentration, "Eau de Parfum");
  assert.equal(next[2].description, "Set de viaje\n\nIdeal para regalar.\n\nIncluye:\n\n• Rosa\n\n• Candy");
  assert.equal(next[2].olfactoryReference, undefined);
  assert.equal(next[3], capillary);
  assert.deepEqual(editorialPlan(next, rows).changes, []);
});

test("body mist notes omit unknown groups without inventing a pyramid", () => {
  assert.deepEqual(confirmedMistNoteGroups("SALIDA: Cereza CORAZON: Rosa FONDO: No confirmado"), [["Salida", "Cereza"], ["Corazón", "Rosa"]]);
  assert.deepEqual(confirmedMistNoteGroups("SALIDA: No desglosadas CORAZON: No desglosadas FONDO: No desglosadas"), []);
  assert.equal(confirmedMistNoteGroups("Cereza y rosa"), null);
});


test("frozen jobs ignore retired presentation without bypassing review for current editorial fields", () => {
  const id = "ALE-0200";
  const legacy = { ...product, id, image: id, volume: undefined, presentation: "4 × 25 ml" };
  const rows = [{ id, masterCategory: "Gift Set", volume: "100" }];
  const [plan] = editorialPlan([legacy], rows).changes;
  const frozen = [{ ...plan, fields: [...plan.fields, { key: "presentation", before: "4 × 25 ml", after: "250 ml" }] }];
  const release = { id: "12345678-1111-4000-8000-123456789012", baseCommit: "a".repeat(40), products: [], photos: [], home: null, editorial: frozen };
  assert.equal(validateReleaseJob(release, release.id), release);
  assert.doesNotThrow(() => revalidateFrozenEditorialPlan([legacy], rows, frozen));
  assert.throws(() => revalidateFrozenEditorialPlan([legacy], [{ ...rows[0], volume: "200" }], frozen), { status: 409 });
  const [next] = applyEditorialPlan([legacy], frozen);
  assert.equal(next.volume, "100 ml");
  assert.equal(Object.hasOwn(next, "presentation"), false);
  const obsoleteOnly = [{ id, fields: frozen[0].fields.filter(({ key }) => key === "presentation") }];
  assert.doesNotThrow(() => revalidateFrozenEditorialPlan([legacy], rows, obsoleteOnly));
  assert.equal(Object.hasOwn(applyEditorialPlan([legacy], obsoleteOnly)[0], "presentation"), false);
});

test("narrow category review tracks Yara by ID and the current store category", () => {
  const yara = { ...product, id: "ALE-0200", image: "ALE-0200", category: "PERFUMES" };
  const row = { id: yara.id, masterCategory: "Gift Set", storeCategory: "GIFT SET" };
  const plan = editorialPlan([yara], [row]);
  const selected = [{ id: yara.id, token: editorialToken(plan.changes) }];
  assert.deepEqual(plan.changes[0].fields[0], { key: "category", before: "PERFUMES", after: "GIFT SET" });
  assert.throws(() => selectEditorialPlan([yara], [{ ...row, storeCategory: "PERFUMES" }], selected), { status: 409 });
  assert.throws(() => applyEditorialPlan([product], [{ id, fields: [{ key: "category", before: product.category, after: "GIFT SET" }] }]), { status: 409 });
});
