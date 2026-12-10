import assert from "node:assert/strict";
import test from "node:test";
import { parseNoteGroups } from "../src/data/olfactory-notes.js";
import { applyProductChanges } from "../src/data/admin-content.js";
import catalog from "../src/data/catalog.generated.json" with { type: "json" };

test("pyramid notes support sheet labels with and without accents", () => {
  assert.deepEqual(parseNoteGroups("SALIDA: Bergamota; CORAZON: Muguete FONDO: Almizcle"), [
    ["Salida", "Bergamota"], ["Corazón", "Muguete"], ["Fondo", "Almizcle"],
  ]);
  assert.deepEqual(parseNoteGroups("Notas de salida: Limón.\nCorazón: Jazmín.\nFondo: Cedro."), [
    ["Salida", "Limón."], ["Corazón", "Jazmín."], ["Fondo", "Cedro."],
  ]);
  for (const legacy of [null, "", "Cítricos y almizcle", "Salida: A Fondo: B", "Fondo: A Corazón: B Salida: C", "Salida: A Corazón: Fondo: C"]) {
    assert.equal(parseNoteGroups(legacy), null);
  }
});

test("Atlas Canyon's new details survive an unrelated release and omit unpublished records", () => {
  const product = catalog.find(({ id }) => id === "ALE-0408");
  const other = catalog.find(({ id }) => id !== product.id);
  const next = applyProductChanges(catalog, [{ id: other.id, before: other, after: { ...other, publish: false } }]);
  const atlas = next.find(({ id }) => id === product.id);
  const { priority: retiredPriority, ...expected } = product;
  assert.deepEqual(atlas, expected);
  assert.equal(atlas.volume, "55 ml");
  assert.equal(atlas.audience, "Unisex");
  assert.equal(parseNoteGroups(atlas.notes).length, 3);
  assert.ok(!next.some(({id}) => id === other.id));
});
