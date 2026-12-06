import assert from "node:assert/strict";

// Reviewed image versions remain available when a product is unpublished.
export function validateInventoryCoverage({ catalog, inventory, manifest, availability, allowPartial = false }) {
  const publicIds = catalog.map((product) => product.id).sort();
  const sourceIds = inventory.products.map((product) => product.id).sort();
  const outputIds = manifest.products.map((product) => product.id).sort();
  for (const [label, ids] of [["catalog", publicIds], ["source", sourceIds], ["output", outputIds]]) {
    assert.equal(new Set(ids).size, ids.length, `Duplicate ${label} IDs`);
    assert.ok(ids.every((id) => /^ALE-\d{4}$/.test(id)), `Invalid ${label} IDs`);
  }
  assert.ok(publicIds.every((id) => sourceIds.includes(id)), "Published product is missing from the source inventory");
  assert.ok(outputIds.every((id) => sourceIds.includes(id)), "Unexpected output ID outside the source inventory");
  if (!allowPartial) assert.deepEqual(outputIds, sourceIds, "Responsive output inventory is incomplete");
  assert.deepEqual(Object.keys(availability).sort(), outputIds, "Browser availability is stale");
  return outputIds;
}
