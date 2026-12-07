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

const approvedBatch = [
  [
    "Erba Pura de Xerjoff",
    [
      "ALE-0025",
      "ALE-0083",
      "ALE-0235"
    ],
    252,
    550,
    "66f8e27e3b695a803cfee03635055f65f1e8e4ccf056154b2aaec12f8a666425"
  ],
  [
    "Le Male Elixir de Jean Paul Gaultier",
    [
      "ALE-0005",
      "ALE-0007",
      "ALE-0041",
      "ALE-0192",
      "ALE-0264"
    ],
    284,
    638,
    "971f952c4d67c60849ce3d5b3107a801f99914a73c2a59a342b295cbfa840187"
  ],
  [
    "Oud For Greatness de Initio",
    [
      "ALE-0013",
      "ALE-0032",
      "ALE-0059",
      "ALE-0139"
    ],
    514,
    936,
    "176b49335d3c8ac0201e659e428dfb64e1caf25c2a755b9e5b4b95fd60bb2e64"
  ],
  [
    "Yum Pistachio Gelato 33 de Kayali",
    [
      "ALE-0036",
      "ALE-0117",
      "ALE-0146",
      "ALE-0240"
    ],
    554,
    1082,
    "c2ac14618b83c719bf3e14be96cdf782a8f5f767044aa8abc90b4209a3ad5616"
  ],
  [
    "Aventus de Creed",
    [
      "ALE-0028",
      "ALE-0039",
      "ALE-0174",
      "ALE-0258"
    ],
    526,
    904,
    "e333274383f40d95007a6cf8e587988b0ec3c46863d49d0bae82a4405135a31f"
  ],
  [
    "Imagination de Louis Vuitton",
    [
      "ALE-0023",
      "ALE-0126",
      "ALE-0252"
    ],
    448,
    1072,
    "2aedd2b08a73a6bfac8c0e52dbe59511981f379424f36f5790510da5904dabf9"
  ],
  [
    "My Way de Giorgio Armani",
    [
      "ALE-0003",
      "ALE-0148",
      "ALE-0221"
    ],
    560,
    1048,
    "2c385621e2ea6fb06de2e2d799f2c0bcc2b4b8ad22fcbb4a88c5c7c589568a35"
  ],
  [
    "Santal 33 de Le Labo",
    [
      "ALE-0087",
      "ALE-0090"
    ],
    408,
    938,
    "e12f5fc7814a766428b30acbc179037ea84971e351d98ea42be34d27024c0240"
  ],
  [
    "Sauvage de Dior",
    [
      "ALE-0049",
      "ALE-0079",
      "ALE-0131",
      "ALE-0225"
    ],
    292,
    666,
    "3b6d8fc5a77445b5396a73dcb21130cae33bcbe9a31c30737550dc4851a2d721"
  ],
  [
    "Tygar de Bvlgari",
    [
      "ALE-0077",
      "ALE-0401"
    ],
    410,
    1126,
    "087f361d9d0bf8f83c07315cddf7ee592c03a911493d0c5ddff7127778b63ab0"
  ]
];

test("the additional reference photos are scoped to reviewed IDs and exact names, with true alpha", async () => {
  for (const [reference, ids, width, height, sha] of approvedBatch) {
    const first = getOlfactoryReferenceImage({ id: ids[0], olfactoryReference: reference });
    for (const id of ids) {
      assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference: reference }), first);
      assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference: reference + " Intense" }), null);
    }
    assert.equal(getOlfactoryReferenceImage({ id: "ALE-9999", olfactoryReference: reference }), null);
    const asset = await readFile(new URL(`../public${first.image}`, import.meta.url));
    assert.equal(createHash("sha256").update(asset).digest("hex"), sha);
    const m = await sharp(asset).metadata();
    const { channels } = await sharp(asset).stats();
    assert.deepEqual([m.width, m.height, m.hasAlpha, channels[3].min, channels[3].max], [width, height, true, 0, 255]);
  }
});
