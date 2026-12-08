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

const prefix = "--decode-ids=";
const productId = /^ALE-\d{4}$/;

// No flag means a full scan. An explicit empty list checks inventory but decodes no files.
export function readImageVerificationScope(args) {
  const flags = args.filter((arg) => arg.startsWith(prefix));
  assert.ok(!args.includes("--decode-ids") && flags.length <= 1, "Use one --decode-ids= flag");
  if (!flags.length) return undefined;
  const value = flags[0].slice(prefix.length);
  return value ? value.split(",") : [];
}

export function selectImageDecodes(outputIds, decodeIds) {
  const requested = decodeIds ?? outputIds;
  assert.ok(Array.isArray(requested) && requested.every((id) => productId.test(id)), "Invalid image verification IDs");
  assert.equal(new Set(requested).size, requested.length, "Duplicate image verification IDs");
  const available = new Set(outputIds);
  assert.ok(requested.every((id) => available.has(id)), "Image verification ID missing from output inventory");
  return new Set(requested);
}
