import assert from "node:assert/strict";
import test from "node:test";
import { freezeVisibility, keepUnpublishedDraft, visibilityRequest } from "../server/admin/visibility.mjs";
import { filterProducts, visibilityBatches, visibilityCandidates, sheetsReleaseStatus } from "../src/admin/model.js";
import { applyProductChanges } from "../src/data/admin-content.js";

const row = { id: "ALE-0001", name: "Prueba", brand: "Aleatur", category: "PERFUMES", image: "ALE-0001", publish: true, priority: null };
const hide = { id: row.id, before: row, after: { ...row, publish: false, name: "Todavía borrador" } };
const pending = { products: [hide], photos: [{ id: row.id }], home: { hero: { title: "Luego" } } };

test("selective publication omits unrelated fields, including those on a selected product", () => {
  const candidates = visibilityCandidates([row], [row], pending);
  const items = visibilityRequest([...candidates.values()]);
  const changes = freezeVisibility(items, pending, [row], [row]);
  assert.deepEqual(changes, [{ id: row.id, before: row, after: { ...row, publish: false }, reconcilePublish: true }]);
  assert.deepEqual(applyProductChanges([row], changes), []);
  const rest = keepUnpublishedDraft(pending, changes);
  assert.deepEqual(rest, { ...pending, products: [{ ...hide, before: { ...row, publish: false } }] });
  assert.equal(pending.products[0].before.publish, true);
});

test("the reviewed states or intended operation cannot silently change before queueing", () => {
  const items = visibilityRequest([...visibilityCandidates([row], [row], pending).values()]);
  assert.throws(() => freezeVisibility(items, pending, [], [row]), { status: 409 });
  assert.throws(() => freezeVisibility(items, pending, [row], []), { status: 409 });
  assert.throws(() => freezeVisibility(items, { ...pending, products: [] }, [row], [row]), { status: 409 });
  assert.throws(() => freezeVisibility(items, pending, [{ ...row, publish: false }], [row]), { status: 409 });
  for (const invalid of [undefined, [], [items[0], items[0]], [{ ...items[0], publish: "false" }], Array(101).fill(items[0])]) {
    assert.throws(() => visibilityRequest(invalid), { status: 400 });
  }
});

test("a filtered selection across pages batches 145 differences and leaves unrelated products online", () => {
  const master = Array.from({ length: 146 }, (_, i) => {
    const id = `ALE-${String(i + 1).padStart(4, "0")}`;
    return { ...row, id, image: id, publish: i === 145 };
  });
  const draft = { products: [], photos: [], home: null };
  let catalog = master.map((p) => ({ ...p, publish: true }));
  const candidates = visibilityCandidates(master, catalog, draft);
  const filtered = filterProducts(master, { status: "hidden" }, catalog, draft);
  const batches = visibilityBatches(filtered.map((p) => candidates.get(p.id)));
  assert.deepEqual(batches.map((batch) => batch.length), [100, 45]);
  for (const batch of batches) catalog = applyProductChanges(catalog, freezeVisibility(visibilityRequest(batch), draft, master, catalog));
  assert.deepEqual(catalog.map((p) => p.id), [master[145].id]);
});

test("Sheets is shown as confirmed only after the worker confirms it", () => {
  assert.match(sheetsReleaseStatus({ phase: "syncing", status: "failed" }), /Por verificar/);
  assert.equal(sheetsReleaseStatus({ phase: "verifying", status: "failed" }), "Confirmado");
});
