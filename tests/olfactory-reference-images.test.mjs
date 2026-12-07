import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import { getOlfactoryReferenceImage } from "../src/data/olfactory-reference-images.js";

const approvedReference = "YSL Men de Yves Saint Laurent";

test("the verified reference image stays limited to the explicitly reviewed perfumes and reference", () => {
  const allowed = ["ALE-0002", "ALE-0074", "ALE-0150", "ALE-0232"];
  const p = { id: allowed[0], olfactoryReference: approvedReference };
  for (const id of allowed) assert.equal(getOlfactoryReferenceImage({ ...p, id })?.name, "YSL Men");
  assert.equal(getOlfactoryReferenceImage({ ...p, olfactoryReference: "Y Elixir de Yves Saint Laurent" }), null);
  assert.equal(getOlfactoryReferenceImage({ ...p, id: "ALE-0999" }), null);
  assert.equal(getOlfactoryReferenceImage(p).name, "YSL Men");
});

test("the reviewed reference thumbnail retains real transparency", async () => {
  const record = getOlfactoryReferenceImage({ id: "ALE-0002", olfactoryReference: approvedReference });
  const asset = await readFile(new URL(`../public${record.image}`, import.meta.url));
  assert.equal(createHash("sha256").update(asset).digest("hex"), "8a909808b6fbe10361fce169c9f1b6f5cde00aeefb3d21b0ac494200bde8d1d7");
  const metadata = await sharp(asset).metadata();
  assert.deepEqual([metadata.width, metadata.height, metadata.hasAlpha], [record.width, record.height, true]);
  const { channels } = await sharp(asset).stats();
  assert.equal(channels[3].min, 0);
  assert.equal(channels[3].max, 255);
});
