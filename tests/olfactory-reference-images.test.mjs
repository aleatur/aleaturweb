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
  ],
  [
    "Baccarat Rouge 540 de Maison Kurkdjian",
    [
      "ALE-0045",
      "ALE-0048",
      "ALE-0209",
      "ALE-0233"
    ],
    642,
    1084,
    "69f18db532cc3695916103fee8b25baff21862359b8a6fdead99ef89f5465730"
  ],
  [
    "Baccarat Rouge 540 Extrait de Maison Kurkdjian",
    [
      "ALE-0210"
    ],
    634,
    910,
    "64a23933398b1114acd632fa9b4c820b20c53ae2abd5779465995d4c2f3c41be"
  ],
  [
    "Wild Vetiver de Creed",
    [
      "ALE-0547"
    ],
    506,
    910,
    "d72805c66f7e0acfa786c21beacdc28b9cd812727b6a0b7b1dcd5290f9f23432"
  ],
  [
    "Woman de Ralph Lauren",
    [
      "ALE-0030"
    ],
    1158,
    1582,
    "eae76478f2dd7aa769d966b3aa3f26bbb7af84d0763faa4584991b7bf255dae2"
  ],
  [
    "XJ 1861 Naxos de Xerjoff",
    [
      "ALE-0265"
    ],
    422,
    938,
    "d71c44dfce8e812cf1b6de3d8eb333342f22f9d17ae367ab7bcac01500d997f5"
  ],
  [
    "Y Elixir de Yves Saint Laurent",
    [
      "ALE-0152"
    ],
    438,
    938,
    "0adbb95b276e7e37c3594168e0b4bc34479ed7319c24a3a49a12c38d946548db"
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

test("Baccarat Eau de Parfum and Extrait never share a thumbnail", () => {
  const edp = { id: "ALE-0209", olfactoryReference: "Baccarat Rouge 540 de Maison Kurkdjian" };
  const extrait = { id: "ALE-0210", olfactoryReference: "Baccarat Rouge 540 Extrait de Maison Kurkdjian" };
  assert.notEqual(getOlfactoryReferenceImage(edp).image, getOlfactoryReferenceImage(extrait).image);
  assert.equal(getOlfactoryReferenceImage({ ...edp, olfactoryReference: extrait.olfactoryReference }), null);
  assert.equal(getOlfactoryReferenceImage({ ...extrait, olfactoryReference: edp.olfactoryReference }), null);
  assert.equal(getOlfactoryReferenceImage({ id: "ALE-0364", olfactoryReference: "Side Effects de Initio y Baccarat Rouge 540 de Maison" }), null);
});

const thumbnailHashes = {
  "/references/thumbnails/aventus.webp": "ce4f940aa144bd36b3c85fa1a2bb2a1dc22a28d6ed718343911f4189a868b819",
  "/references/thumbnails/baccarat-rouge-540-edp.webp": "63e721b0ae955fbb44ca527c93dab511c5a519183030d116b43fe0253fda5f95",
  "/references/thumbnails/baccarat-rouge-540-extrait.webp": "e6d18af057ffb03972770988cc8224f294b94906e0299ad0fc61aee244ae9cea",
  "/references/thumbnails/erba-pura.webp": "7fd5a7a6363d9eb931a7f1cdb11238bcb448794f9f8bbff4f1becd474e6b369d",
  "/references/thumbnails/imagination.webp": "f5c3f9d9769a950a0f63ec8cefd0fb3e3527821f329bbf6fa9b85008bd80b80b",
  "/references/thumbnails/le-male-elixir.webp": "f35175b49a967c735c0b565496e2c6f072865112614d8992f3246a6e89754e97",
  "/references/thumbnails/my-way.webp": "df57b210f5e88c86330762760e826d0d1bb0901dc6d07bf45dafb378caadf3f1",
  "/references/thumbnails/naxos.webp": "317f9faf0eda5fa8bd8001c03c0a814e8896dbfd1fe28fbd5cfafd84957c6d34",
  "/references/thumbnails/oud-for-greatness.webp": "66a00b3f528bb3ffbe29b1f6bf2f644aa0780a984ec9a05ca9bdecb4a3d6008b",
  "/references/thumbnails/santal-33.webp": "64e6d4423e491d3179302eabe0f77ce56c8c4df080a356e2da4f69157667c155",
  "/references/thumbnails/sauvage.webp": "64111eeda39a02c6a9c1ea45be8607b2ce06e95e0d0151994e05acdb128c24bb",
  "/references/thumbnails/tygar.webp": "e9796700f6cd48004db51a7b09f82e9193c06fd5e8936f4efa0ad40e0b6960a2",
  "/references/thumbnails/wild-vetiver.webp": "9f254ea93cc66ed16a84d373b00c7c059d43d2e3f15b4b7900175c1fd3af2d92",
  "/references/thumbnails/woman-ralph-lauren.webp": "5987574f745bc2d196bf7197dbe3fef41173cbd35e9028918f8a11624990aa25",
  "/references/thumbnails/y-elixir.webp": "0285b372360e50133ff6fa111d3bc79ab51fbf003cfec37c15ffb7d736c9560c",
  "/references/thumbnails/ysl-men.webp": "692aa298d964e8ea69ca10fc1d4ca3cfa636bedd7ac828d38c55424c77a8dd74",
  "/references/thumbnails/yum-pistachio-gelato-33.webp": "47f6c494b29058eb6ed378ca31415153f6940d5dd9dc2169633ba554bcc2672e",
};

test("approved reference thumbnails retain their pixels, transparency and 3x display bounds", async () => {
  const examples = [
    [approvedReference, ["ALE-0002"]],
    ...approvedBatch,
  ];
  for (const [reference, ids] of examples) {
    const record = getOlfactoryReferenceImage({ id: ids[0], olfactoryReference: reference });
    assert.match(record.thumbnail, /^\/references\/thumbnails\/[^/]+\.webp$/);
    const source = await readFile(new URL(`../public${record.image}`, import.meta.url));
    const thumbnail = await readFile(new URL(`../public${record.thumbnail}`, import.meta.url));
    assert.equal(createHash("sha256").update(thumbnail).digest("hex"), thumbnailHashes[record.thumbnail], record.name);
    const metadata = await sharp(thumbnail).metadata();
    const { channels } = await sharp(thumbnail).stats();
    assert.ok(metadata.width <= 114 && metadata.height <= 210);
    assert.equal(metadata.hasAlpha, true);
    assert.equal(channels[3].min, 0);
    assert.ok(channels[3].max >= 192, `${record.name} must contain a visible subject`);
    assert.ok(thumbnail.length < source.length / 2, `${record.name} should save at least half the download`);
  }
});
