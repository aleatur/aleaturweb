import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import { getOlfactoryReferenceImage } from "../src/data/olfactory-reference-images.js";
import { getPerfumerPortrait } from "../src/data/perfumer-portraits.js";

const approvedReference = "YSL Men de Yves Saint Laurent";

test("portraits require the approved ID and reference and distinguish collaboration and co-authorship", async () => {
  const fixtures = [
    ["ALE-0094", "Perfumista Dalia Izem", "Perfumista", "dalia-izem"],
    ["ALE-0562", "La Nariz detrás de esta fragrancia es Dalia Izem", "Perfumista", "dalia-izem"],
    ["ALE-0567", "Perfumista: Dalia Izem", "Perfumista", "dalia-izem"],
    ["ALE-0569", "Perfumista: Nanako Ogi", "Perfumista", "nanako-ogi"],
    ["ALE-0555", "Creación original de la marca en colaboración con Ebraheem Alsamadi.", "Colaboración creativa", "ebraheem-alsamadi"],
    ["ALE-0565", "Fue creada por Jordi Fernández y Gaël Montero", "Perfumistas", "jordi-fernandez-gael-montero"],
  ];
  for (const [id, olfactoryReference, label, file] of fixtures) {
    const product = { id, olfactoryReference };
    const portrait = getPerfumerPortrait(product);
    assert.equal(portrait?.label, label);
    assert.equal(portrait.thumbnail, `/references/portraits/${file}.webp`);
    assert.equal(getPerfumerPortrait({ ...product, olfactoryReference: "Otra referencia" }), null);
    assert.equal(getPerfumerPortrait({ ...product, id: "ALE-9999" }), null);
    assert.equal(getOlfactoryReferenceImage(product), null);
    const image = await readFile(new URL(`../public${portrait.thumbnail}`, import.meta.url));
    const { width, height, hasAlpha } = await sharp(image).metadata();
    assert.deepEqual([width, height, hasAlpha], portrait.wide ? [300, 169, true] : [144, 198, new Set(["dalia-izem", "nanako-ogi"]).has(file)]);
  }
});

test("the Chocolate Greedy thumbnail is served only for Choco Overdose with that exact reference", async () => {
  const product = { id: "ALE-0563", olfactoryReference: "Chocolate Greedy de Montale" };
  const image = getOlfactoryReferenceImage(product);
  assert.equal(image?.name, "Chocolate Greedy");
  assert.equal(image.brand, "Montale");
  assert.equal(getOlfactoryReferenceImage({ ...product, id: "ALE-0562" }), null);
  assert.equal(getOlfactoryReferenceImage({ ...product, olfactoryReference: "Chocolate Greedy" }), null);
  const thumbnail = await readFile(new URL(`../public${image.thumbnail}`, import.meta.url));
  const { width, height } = await sharp(thumbnail).metadata();
  assert.deepEqual([width, height], [91, 210]);
  assert.equal(createHash("sha256").update(thumbnail).digest("hex"), "c1f259d6bd55f6f2561f5c6877499193a4b2f5461fac9ed239d06d6220751ce5");
});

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
  ],
  ["Althair de Marly",["ALE-0104","ALE-0281"],543,1066,"18caae7a0ab809381ec0de28fe970ba8a65b437a65765744ad29686b1fea9490",255],
  ["Angels Share Anniversary Edition de Kilian",["ALE-0162"],844,1072,"a3c846395871fdf9daa11ecd65891e3f867077d8b1d313edeb439c5169fe99f9",255],
  ["Angels Share de Kilian",["ALE-0161","ALE-0203"],798,996,"72b47aec18a2cbf48d471c7458c04d1f76bbd0640f971339217771a786921dd9",255],
  ["Angels Share Paradise de Kilian",["ALE-0414"],847,1100,"3fe1dae4dd567b547f4f280deb5e01960a6506278fb3efa9a09c21cd8ae3bec7",255],
  ["Bleu de Chanel Parfum de Chanel",["ALE-0549"],732,1020,"dfd7fcab518ede1e80f8f223044ebe1e0d005473429704475869665e56d5f7e3",255],
  ["Scandal Pour Homme Absolu de Jean Paul Gaultier",["ALE-0078"],496,911,"a662d37d1b22e7a46c87b0c66ba3ae357fcc0ed49fd9a3fdebcc7dfaa0737039",255],
  ["Scandal Pour Homme de Jean Paul Gaultier",["ALE-0229"],552,940,"163af291b4a394883f6ff2df28ed7cc8dcde0e545498087de5cdc3e154482d3d",255],
  ["Scandal Pour Homme Le Perfum de Jean Paul Gaultier",["ALE-0071","ALE-0072"],323,568,"e5e56dc9df7f467213655953373891e76e6cb4ee5a6babb8d2c387813b49bb03",255],
  ["So Scandal! de Jean Paul Gaultier",["ALE-0228"],428,1062,"68f49e6c1ccd545e2ee5dacf6259a5779ab5cbc719ed7f1a61931f6fdb1b8108",255],
  ["Plum Japonais de Tom Ford",["ALE-0448"],616,1264,"c368ce9977dfacbd9e240de81f2e24712991ded915dbdfbc739b3f2a2907377c",255],
  ["Poison Girl de Dior",["ALE-0201"],926,1242,"94134a7a27da03f817171b3da359f580fb3d970c704131a465e3fae4910e4745",255],
  ["Pour Femme Dylan Purple de Versace",["ALE-0155"],462,586,"d940cdfdb7c2938f132d3baef796e5118a0ad8c4dddcebba9f75130f4a38d158",255],
  ["Prada L'Homme de Prada",["ALE-0187"],437,906,"118961e18dbc714315b7c1c888237fe3c429b507b17ea0de37fdc7d63f95d3e9",255],
  ["Red Tobacco de Mancera",["ALE-0054","ALE-0471"],559,1400,"6f1dddb18344fec4a3d6db0f73ab28f416b9aa73642dbcf35316a05b84d2640c",255],
  ["Stronger With You de Armani",["ALE-0069","ALE-0263"],550,899,"3926c9eeacba9829457f518325c60c5c2dd25e533ad3373aab50111fd10078a4",255],
  ["Stronger With You Intense de Armani",["ALE-0523"],1284,2194,"ed435184de8679bddf0d320fb42e72ffd236a5f0e1d6e96ad2ef8cd3faf77af8",255],
  ["Symphony, de Louis Vuitton",["ALE-0408"],318,762,"dfe86a41019ff7e33b5c99e0086ccbe0dfb62e566a3e7eb06d8f02ae098547ff",255],
  ["Lost Cherry de Tom Ford",["ALE-0063"],558,1071,"07b4f3a65dc78ee7214bfc964d8ff361c8c30a1123624d83f81b02dc046eee94",255],
  ["Match Point de Lacoste Fragances",["ALE-0058"],514,1104,"3629e0a293728e3e4ec00c8726106c209f9c533b8b92e4f3105c87b40f5c6993",255],
  ["Roses Musk de Montale",["ALE-0027"],284,701,"44fb7f4a887d43f06c6024fe571519122cc3b0a0e9c9b7054baaa3f933d5f918",255],
  ["Santal Greenery de Dries Van Noten",["ALE-0266"],352,896,"77205ebe9b7add7f11df523d1b147f2d011d0eb00bd7aa56807ed86eae7e9191",255],
  ["Tales of Amber de Goldfields & Banks Australia",["ALE-0410"],408,942,"d577f91e56090216eecfd19672ac3d4ce4dc7a11ff9107ba374807555cdc3481",255],
  ["Terroni de Orto Parisi",["ALE-0171"],496,1078,"ebf557b64555397b4a04732766e901ff130dbe50e294a393d56688b38b73c299",255],
  ["The Most Wanted de Azzaro",["ALE-0125","ALE-0132"],444,830,"b67c54adff802b87a7bba372de5231adff30ce2c035949f6531b664767faaf52",255],
  ["Love Don't Be Shy by Kilian Paris",["ALE-0124","ALE-0255"],553,1092,"425030bf6ff68186d945db38751f08d2774c7d7ec19b861af3359f2e2cc94ec9",255],
  ["The Only One Intense de Dolce & Gabbana",["ALE-0166"],248,478,"189525a8d59a14f07408bbc6bd4d1924552cac23cd22e45173219cc730a99e10",255],
  ["The Wedding Silk Santal de Kayali",["ALE-0193"],326,633,"5de8200df2f16faef56bb0d496d44e3f141cb2dc5a9816811ce52017c35910ed",255],
  ["Ultra Male Intense de Jean Paul Gaultier",["ALE-0075"],396,890,"0901a3e54dcc1d68dc2ac85336b76c04d6633470fa3b5cc97e59bc1a71888eab",255],
  ["Ultra Male de Jean Paul Galtier",["ALE-0004","ALE-0031","ALE-0076"],396,890,"0901a3e54dcc1d68dc2ac85336b76c04d6633470fa3b5cc97e59bc1a71888eab",255],
  ["Virgin Island Water de Creed",["ALE-0134","ALE-0259","ALE-0261"],694,1236,"1c4dd4c0ce7d320f576e4d95e9fd7cff9a916c749597f0f5e96f75f6857a1087",255],
  ["Yum Boujee Marshmallow de Kayali Fragrances",["ALE-0073"],462,909,"cddb41533093a1431dd4e45032f047c3b512592f6c5d9d8683faf9ea5b157f9e",255],
  ["212 Men de Carolina Herrera",["ALE-0493"],332,871,"b98653bc74ae98e479a49defb2e029d03a822e52b60c03f524d6b194153a99fb",255],
  ["212 VIP Rose de Carolina Herrera",["ALE-0231"],425,1182,"7b660597877c3312702e498e14d2ac5b230c6e2e56411ad1b658ec0b721334c5",255],
  ["Acqua di Giò Parfum de Armani",["ALE-0143","ALE-0177"],470,906,"c5877702640e3a03ca897c49f5243c8a3aa32ab09f5a4ca8febbd7484aa3b4f9",255],
  ["Acqua di Giò Profondo Parfum de Armani",["ALE-0251"],466,894,"95866cb74a4037cfe37adab204b4fb1e2b8c8a3679d30ebbb5233c91a88ba9d5",255],
  ["Acqua Vitae Forte de Maison Francis Kurkdjian",["ALE-0001"],566,936,"279d4766568c1223caa90ddcad2f52b5f009de56a56aac50cfcc7d840a28d51b",255],
  ["Afternoon Swin de Louis Vuitton",["ALE-0070"],290,692,"dd8791f626b4823becedea56d88c5fe35f07264bd3d94711060e89c6befa6914",255],
  ["Allure Homme Sport de Chanel",["ALE-0204"],474,729,"dcfc28478618f7b8b54626a826032da26e8846c25c66a3574a4cdd267a5ee45d",255],
  ["Angel Nova de Mugler",["ALE-0178"],796,1106,"e1ae38d9dcd2adc3827c2d50c78265c5b2c2f0990a4134175f4ff4b869b397e5",255],
  ["Ani de Nishane",["ALE-0103"],362,578,"c9a87b4c2183b89c8dbaf679293fdaf389fb9dd6515db4aa054b39f948fa843f",255],
  ["Arabians Tonka de Montale",["ALE-0024"],300,740,"040bcf008e2a17f3a3b154450dc8b21d745b9b19d47d9c7193ce59ae70f4c6b2",255],
  ["Atomic Rose de Initio",["ALE-0033","ALE-0136"],548,1055,"c656c4917cd40b3111b9d26b3a8087974a520b453bd636a179077d009d4f3f57",255],
  ["Babycat de Yves Saint Laurent",["ALE-0247"],335,1040,"a8e1dfbfcf70f367f0b7e07e2e96d06a1d9425f2458acfe86fb0b1d1db742339",255],
  ["Bad Boy de Carolina Herrera",["ALE-0208"],460,940,"54b21343d9d7eb4ed10a0ffb7527cc5ae8d658c07a12866fe6da80ad29376811",255],
  ["Goddess de Burberry",["ALE-0042","ALE-0122"],460,713,"2052fa3d324d8c256c43cc058c5902609521aa1ffe04e35561fcc191d67d1034",255],
  ["Good Girl Blush de Carolina Herrera",["ALE-0138"],637,1397,"824ef2457788bdd33cce4d10563c3d0434a2588549dbb9ba75c68f3713bd415a",255],
  ["Good Girl de Carolina Herrera",["ALE-0188","ALE-0207"],258,570,"a592bfacac5ee033077047aafae05e6c2fe2ea4b23726db06bf558ddb12eb7bd",255],
  ["Homme Intense 2011 de Dior",["ALE-0168","ALE-0472"],366,716,"c551ebc9b5c0325d40d70131b3ae8957b124b792be7a6f100fee04386be08af1",255],
  ["Il Padrino de Sospiro Parfums",["ALE-0409"],428,932,"feb1c946a56b993f82e5aea944dee1931d7a59467e59da0fb31bbc7dc118e58f",255],
  ["Invictus Acqua de Paco Rabanne",["ALE-0089","ALE-0157"],622,907,"e2da78b92fbec6cc70e1e85bf67f0e011e8d2ae3848571d0e47aed28b0951f81",255],
  ["Invictus de Paco Rabanne",["ALE-0088","ALE-0250"],760,1136,"ecc3c3e5c8061ab9300f3622ed45c45a42ba51e4df4d888e7f7aa89708b842c3",255],
  ["Invictus Platinum de Paco Rabanne",["ALE-0060"],730,1022,"4c12a0b0f35692d516b6462a34a8509fbbacb453f287b6ec46e576c40cbf5e9f",255],
  ["Kirke de Tiziana Terenzi",["ALE-0142"],740,1152,"bbc041898c0d22a0e9e5fc50b9febc29a51618e821fefb5f2968e1e55d6fd727",255],
  ["La Belle Le Parfum de Jean Paul Gaultier",["ALE-0215"],392,997,"79e8b32278eef5ded1aa0a9e829aac41443b86fedd18f1c6efc11963539715e5",255],
  ["La Nuit del Homme de Yves Saint Laurent",["ALE-0121"],556,910,"b1ab382562ecc5971f015cc0a37caa3013967bf86c9ee3e1b78322582017038b",255],
  ["Le Beau Le Parfum de Jean Paul Gaultier",["ALE-0254"],410,878,"884d964a02540b0f76cb409191399ee697456d36c9029d2c09f0c1feae5385cb",255],
  ["Le Beau Paradise Garden de Jean Paul Gaultier",["ALE-0180","ALE-0256"],422,907,"1e13fabe3e460c73b474e96993b7445d86cd81715060ea045f397559c1b15de2",255],
  ["Le Male de Jean Paul Gaultier",["ALE-0217"],496,1129,"4b138ece28cd6faae2ad0aec52045387657b64cb43a329c13a2ee4293bcfb006",255],
  ["Le Male Essence de Parfum de Jean Paul Gaultier",["ALE-0154"],390,936,"f0bf4d6ee1fb08b52ffde4ffaea068bbd117c09ba4830584d6968476785b53c2",255],
  ["Le Male Le Parfum de Jean Paul Gaultier",["ALE-0216"],480,1064,"b0e795c2ac260d4b5a8f1cc0dc6ca2f9278723687468b18d8786937ec7e5fcd2",255],
  ["Le Beau de Jean P. Gaultier",["ALE-0061"],475,1044,"095375c38e5df5d1013703a62f4fe332390c55289a8d270834910abfdc65a9cb",255],
  ["Le Beau de Jean Paul Gaultier",["ALE-0477"],475,1044,"095375c38e5df5d1013703a62f4fe332390c55289a8d270834910abfdc65a9cb",255],
  ["Bianco Latte de Giardini Di Toscana",["ALE-0145"],516,908,"1094e53da2fdf197cb7c840c30e54ad4e39d92327b674bec0bd7f07660c437b1",255],
  ["Bitter Peach de Tom Ford",["ALE-0214"],570,1079,"28b0f317573b4ad20f60c9ac3cb5d09c9a3e08100f0407a1ef954a60e7c2bb9c",255],
  ["Black Opium Over Red de Yves Saint Laurent",["ALE-0176"],630,905,"dfacf2c140e3b716231171ef78d4b4d05a0da5b476e6738612fabc9a4a0497d1",255],
  ["Black XS de Paco Rabanne",["ALE-0184"],760,852,"e71f251068c06fb6e0d135bd1426126f467cc7097f6d24c58e369bfa587545b5",255],
  ["Blanche Bete de Les Liquides Imaginaires",["ALE-0415"],478,1046,"da648d77894283977d481a35b3366013932d00150b5fd88b2fcf0d968375bc96",255],
  ["Bloom Intense de Gucci",["ALE-0170"],492,915,"b2299cba747e65de86dba66cb8f3a0864cee5c74c9c1b28359b80f486448e581",255],
  ["Blue Moon Ginger Dash de Kilian",["ALE-0164"],802,1022,"3560260cfddc4e4557b55b03049e31524ffa23e6dfad9f099e114986bc86725c",255],
  ["Blue Talisman de Ex Nihilo",["ALE-0129"],456,1077,"32b6f8544311c2dca687d3d2f904da89d885a4a99ef879a405419812c151ba27",255],
  ["Born In Roma Intense Donna de Valentino",["ALE-0245"],485,714,"4455e56681bfc185df8ef1a831c02fcb3d11c05e31f869a0a663503c95b79c95",255],
  ["Born In Rome Extradose Donna de Valentino",["ALE-0085"],752,1106,"66b106a3593c7f2f489b8547dea691838f8eb34d96d5563de9a2e7fa91696732",255],
  ["Born In Rome Extradose Uomo de Valentino",["ALE-0086"],591,1058,"babbcf706dd8ce0b550dc9ae57c01776f32709b9f0b18c36b80cc90516919e6a",255],
  ["Boss Bottled Elixir de Hugo Boss",["ALE-0133"],436,1004,"bf2caba8d00e58ecbeec3f7a68f60ea55b2eefa10e69fd71f67655b6a79897f5",255],
  ["Brompton Immortals Extrait de Parfum Ex Nihilo",["ALE-0253"],448,1108,"d25873ce1a05e966f52f8e5818c026a8eec82a1c766f408a8dc9454d3aa11259",255],
  ["Brown Choco de Khadlaj Perfumes",["ALE-0065"],464,927,"bc6d79f536b8b375077c3a1fde54e325ad3701bb7be6cd602ca06513a426197b",255],
  ["Burberry Her de Burberry",["ALE-0034","ALE-0327"],532,972,"02510643e4f812457faad6a8d94a4f0fa970028c96ca0909d7d10b7a423bf8aa",255],
  ["Burberry Her Elixir de Burberry",["ALE-0198","ALE-0260"],592,1052,"c8ffcba00ac05026e4d336f9ed05b7184288125ff1bd4f7e98b1c478f57d7413",255],
  ["Carmina de Creed",["ALE-0195","ALE-0206"],273,470,"0149075fde90f0670b117bec44380b969cbd15441fcee1fde9388954b3145c79",255],
  ["Centaurus de Creed",["ALE-0191"],520,930,"1248307a5f38c804903492a53c2bd305f24bbdb54acd12cc6bee3a9654e04158",255],
  ["Chance Eau Tendre de Chanel",["ALE-0212"],878,1144,"88e467a0338c6140c0bd08f46470c820d7995482c877875e018fc5dd08b8e852",255],
  ["Cherry Smoke de Tom Ford",["ALE-0167","ALE-0474"],640,1400,"a9ece6707f93faf4c9b6f7e0776e168be113981e59a20d8a6c00b4b96f204ff4",255],
  ["Coco Mademoiselle de Chanel",["ALE-0050","ALE-0213"],687,1182,"fc77b9461539a172d606fc12d5de8dc8bf7d5e3f9459dedfd2d92832718de145",255],
  ["Coco Vanille de Mancera",["ALE-0186","ALE-0222"],380,790,"06087b1dd924a82b07d28737f6c0245d38dd68e0e3043c7e6175cdc734fca113",255],
  ["Code Profumo de Armani",["ALE-0008","ALE-0160"],290,931,"22d25c3605493e8d252b9b476dd7732859185e6516f550832fc5181a8306665c",255],
  ["Delina de Marly",["ALE-0038","ALE-0234"],446,927,"5da83f9cc28882f1381464b493bcf9d7701b96475dff3f3d6f90cd4d63856a80",255],
  ["Delina Exclusif de Marly",["ALE-0246"],516,1071,"87cdc17c4beb64e50a82dae6c686c3115c6f22e2de3898263df85b4f99caf627",255],
  ["Devotion de Dolce&Gabbana",["ALE-0196"],384,933,"68821cc59921dc2416357ab09e356a08fbc906c7d294b013396ec12bc5ce78d2",255],
  ["Donna Born in Roma Green Stravaganza de Valentino",["ALE-0473","ALE-0491"],630,931,"b40d3f2c09c74f364ccea7c3a188f1b6c2bdc8cb584d1044c729a95b505bfb04",255],
  ["Eau Intense Vetiver de Hermes",["ALE-0513"],506,899,"78dc3eeeac4226a7d280e8af4987116dac0c11785e80c348ee38a3cc5ee35ebd",255],
  ["Eden Juicy Apple | 01 de Kayali",["ALE-0140"],474,935,"b5cd5f16c7ac259a837146fcf25669260a4f05119e1803041ef6e8d3c8e1772b",255],
  ["Explorer de Montblanc",["ALE-0469"],422,890,"aaca61794c7a1a7074b7a82b681ef5f73020b7ef3f98b557a865650b7723b186",255],
  ["La Vie Est Belle de Lancome",["ALE-0249"],1140,1301,"854eafc65c6d624d0cdcde4858e059762c5a10e874b96607484fa6b4368a7aa3",255],
  ["Layton de Parfums de Marly",["ALE-0236"],536,1051,"85d71ba278b675936a82f0c027b23f1a3d99270e90674ae2fc311b04f6ac36c5",255],
  ["L'Homme Ultime de Yves Saint Laurent",["ALE-0056"],666,1060,"7f8e449caf022f16fbba6df10b2a6d299ea47a7c9b90c65ed671a7abbb6b8f94",255],
  ["Libre de Yves Saint Laurent",["ALE-0488"],626,1208,"62b93a9c070abf7cafa3056ae6eb8570c54ca9d30fc4ecb56f6379599b0e1bbd",255],
  ["L'Imperatrice 3 de Dolce&Gabbana",["ALE-0446"],366,886,"b5ff3e129b09a0b3ea8091cd05d4b8a2c5fbe9000f4bd35819200e2f113b319a",255],
  ["Gris Charnel Extrait de BDK Parfums",["ALE-0405"],448,1110,"fa3447357141253b049d41336d650c6003acdc5939eb1ab9d467888c578a77f8",255],
  ["Linterdit de Givenchy",["ALE-0035","ALE-0153"],458,894,"1f659fc3640e1c42e3da65d9117fa4492eaaf05f91bc1f72fdc20334a83769d8",255],
  ["L'Red Tea Vetiver de Clive Christian",["ALE-0144"],357,938,"2aca9cf498ecb141ad5147b103343edeeb3858daef18a9b17af3f2b7b1ca7c10",255],
  ["Megamare de Orto Parisi",["ALE-0135"],563,1242,"e8240e3b38c61990aa44c80407fb7a0c9c2e672b8c1e134415cdee7263613506",255],
  ["Meow de Katy Perry",["ALE-0057"],358,922,"5ee14ffbec19cbe5142ccaaffd9032ce3080d455d37728c6308465d5fc0971f7",255],
  ["Milesime Imperiale de Creed",["ALE-0026","ALE-0044"],588,1074,"7b5e3b9d481852929022412bc96b9238b1df8e05bea67bf043307018ac5d7df0",255],
  ["Eros Flame de Versace",["ALE-0248"],612,840,"f52007bc482aa510dbe025abcf5869bb02a75df3e7c115e8aaed876ffe4fe860",255],
  ["Eros Najim de Versace",["ALE-0185"],621,854,"d4c1a14b50c6ea75e918292795633eb3b23335813f1a16df65a62e7ec0762593",255],
  ["Fame de Paco Rabanne",["ALE-0202"],686,1400,"fa84bbee336155dbfcbd5bc41f054e072835e77f46939876762468c445c18545",255],
  ["Flamenco de Ramon Monegal",["ALE-0006"],680,1072,"7a5a7087bbe2dd8153e76cab909bfe211c45c1fb7acf1bb9adc1e4acadb2fdd0",255],
  ["God of Fire de Stéphane Humbert Lucas 777",["ALE-0067"],441,1080,"c3f63b2ea22927e2fc91241db2618d81aa70f03a7bc98bf52a478fda20542255",255],
  ["Grand Soir de Maison Kurkdjian",["ALE-0413"],550,910,"c3fc8e133bb5d09fe5e59d4cd0c61d9bd65664f7639da84ea8e8e9967c081294",255],
  ["Green Irish Tweed de Creed",["ALE-0022"],574,1049,"8166a1450e5f685853fd3667d4e8a0ea3f47e0f6d230b85996056a1fae06d5fa",255],
  ["Gucci Bloom Eau de Toilette de Gucci",["ALE-0262"],519,904,"b0809bf4e413c40f9616eba0f5f7a04d4022aa8b830599e5e647e8482928b2d1",255],
  ["Hacivat de Nishane",["ALE-0244"],693,1114,"a813714a92058f887e1fc8f16345554ed87cc3372ed91da5d1b4a30a47b57f04",255],
  ["Herod de Marly",["ALE-0218"],494,992,"bdb0607d75680a3c8c62cff432da0c77c808504d67a37104abf8ed7ad9db9678",255],
  ["Dior Homme Parfum de Dior",["ALE-0416"],484,910,"4a5a3990d38ac136dd3d15c562bb3c0c068abb3a1f11b4e7a02432301151caca",255],
  ["Mille Feux de Louis Vuitton",["ALE-0220"],381,906,"a65a65b51fa8c07fc1ef08b5e28f495ae1dc7aab7413762fcc294c7acea83d27",255],
  ["Million Gold For Her de Rabanne",["ALE-0055"],538,902,"9ca39ec669f792d6a5f7708e9b56aab0a91f18a2dbf0ff701b529fb489a7e6d3",255],
  ["Miss Dior Rose N'Roses de Dior",["ALE-0084"],336,762,"a1f2393dcf7f2d1b6b935b2858af7015e0889e599d42bdd2d0536526e0c8340f",255],
  ["More Than Words de Xerjoff",["ALE-0172"],422,922,"3e05871ba7c411b5f96f0ca11cf2cb991f04ca4774211c2734001178717dbb5d",255],
  ["My Devotion Intense de Dolce & Gabanna",["ALE-0123"],332,821,"501939a325d36ca7ebf169cde29051ea49d4125ba58b335965694a7c4382a33f",255],
  ["Neroli Portofino de Tom Ford",["ALE-0224"],564,1067,"d8a35d8f8d6e6599275a30cf3b07e9222e99a9c75f098f8ce800e593d873f96b",255],
  ["Noir Extreme de Tom Ford",["ALE-0068"],526,938,"7ffef6ff2121aebd4ee010433db60aef152d5a0852aff5ca28ab11fdb7a8e51d",255],
  ["Office For Men de Fragance One",["ALE-0147"],526,836,"c07cc9e4932c7fba940f43ae720f95440bf36905595a4a107fba4365023b9309",255],
  ["Ombre Leather de Tom Ford",["ALE-0194","ALE-0223"],580,1069,"597574d957940c84041da0a1ee003a768f9f7926beb112b8b5dfd623cf8cca79",255],
  ["Ombre Nomade de Louis Vuitton",["ALE-0400","ALE-0141"],450,1077,"2f09de4101a76751c2f0b2ce268a890f8484a136d24815e1c5e93945ac4cbea4",255],
  ["One & Only de Gissah",["ALE-0064"],266,906,"17198bad9f09782875cccead471f23ca3a554ecbf6622624e3c13ccdb71b3c95",255],
  ["One Man Show de Jacques Bogart",["ALE-0116"],513,1326,"440f0475c0e7b434b0bef4a7e995e29ea58125b1a9ccb52d6b347c2fc8e2fa59",255],
  ["One Million de Paco Rabanne",["ALE-0115","ALE-0151"],508,1326,"7dd1a3c265a6a7d667c1f2b4a959059e0b5cb9d194ae1a6d2970dcdf4d589240",255],
  ["One Million Elixir de Paco Rabanne",["ALE-0169"],520,1326,"46d094cbf788fce59e54a5d7a27bd8dbb638657082f1ce0c2b09760af2133366",255],
  ["Oud for Happines de Initio",["ALE-0189"],709,1326,"6e0c7d0ad4f083e14f487f6c7f47e8067746ae79151948cc85ba01ca0b0969a9",255],
  ["Oud Maracuja de Maison Crivelli",["ALE-0406"],499,1326,"143857c4415fdfdd28dfa1e4a994339cfd271f06caf48fd79fa4d8fa253514c4",255],
  ["Oud Wood de Tom Ford",["ALE-0012"],691,1326,"7e89f8785801a70bdbe25aa44f026d222386ca59d300360f0a828699f5038a69",255],
  ["Paragon de Initio",["ALE-0120"],711,1326,"f133b90042323f1a5769c1356c5a6dcd3a00cd997b3ccdd52b41a7f88f5e294d",255],
  ["Pegasus Exclusif de Marly",["ALE-0127"],679,1326,"0151f820abb76fe352f314e2ea8fcaade383191fb12fd6386dac5427817ad219",255],
  ["Sauvage Eau Forte de Dior",["ALE-0227"],572,1326,"9067752ce9da639baefd99a5d44d9fc932407b030d0ec3ae78a0a3c75ea0023c",255],
  ["Sauvage Elixir de Dior",["ALE-0226"],737,1326,"e843690b4e688c1a9c16081cfe56b9de6debbc37086794c691870e97c70fe1bb",255],
  ["Sedley de Parfums de Marly",["ALE-0173"],695,1326,"74bf1d83aa953dfc979ff657a2d92ef4fb0f5c2a00733cdda88babda45361436",255],
  ["Side Effects de Initio y Baccarat Rouge 540 de Maison",["ALE-0364"],1006,876,"1d6745c2ab8f6748980b1b6f8488f22a3f5f2d813492409a6a9697d07cfadb6b",255],
  ["Silver Mountain Water de Creed",["ALE-0047"],670,1326,"84ad232bbb5598af7da7e47ea441d6ab039cbc8723bf858e6072154ef349145f",255],
  ["Stellar Times de Louis Vuitton",["ALE-0430"],552,1326,"1e0613daf05ffd21cf29e3859024b22a79df3cf3cf75a4375fd7d7a51b1f137d",255],
  ["Stricnina de V Canto",["ALE-0190"],555,1326,"1323a8e52ac5a5602594cb2278db1cf8c0de8aa545ca12dce9df7b13ccc2a266",255],
  ["Sugar Addict de Borntostandout",["ALE-0407"],669,1326,"d1dfffa4c9cfa61e49ab1b47046439356d7b2a6c1d9ba416fcd64634f4299d96",255],
  ["Perfect Intense de Marc Jacobs",["ALE-0199"],711,1326,"15d0084a9c344dd8418f5c5d08bd8bf6356a8ccad61f36d59fd705e59b124787",255],
  ["Perseus de Marly",["ALE-0130"],677,1326,"da59d8484ab33678fcfb07dbd807e8ff8595286d889ddf5f63f86862e6b6cfae",255],
  ["Phantom de Paco Rabanne",["ALE-0158"],748,1326,"b8aeeba60591200ddcc1a786033cb90fb3de5e460a9cf8e6f0474ecda86b627a",255],
  ["Pour XS for Her de Paco Rabanne",["ALE-0447"],875,1326,"d7ec8894c718d8090d5742e5c9addfe310ba01d552792db767f736a5f4b0f8db",255],
  ["Prada de Paco Rabanne",["ALE-0156"],1006,1020,"5e2f7fa1000c74d49ef77b0ae920af80cb8573888a76b5c0b93a217c8fdc9832",255],
  ["Quatro Pizzi de Xerjoff",["ALE-0182"],817,1326,"7b9f4651838823804bed69f810a4631c83a7b99c3b0c8563da859aa6c556c146",255],
  ["Queen of Silk de Creed",["ALE-0043","ALE-0459"],768,1326,"b98a2e94b9ccb37a7fae95083e31ab1fd8ee88f20076e7d261bdc1fb645c9c59",255],
  ["Summer Hammer de Lorenzo Pazzaglia",["ALE-0062"],724,1326,"9adadff74930aaea5f97ef902e147986e7dab78339f351a258a54246ffaf4eb9",255],
  ["Thank U Next de Ariana Grande",["ALE-0397"],1006,1088,"12b2d752413d5cd24492435ea0e812c5e4ba380eb92a371538c58099bd83267c",255],
  ["The Favourite de Penhaligons",["ALE-0179"],1006,1271,"446c2ff41208cb0794b9a382da43f592d6e65410beaadbc2a41541df1614cacf",255],
  ["The One Luminuos Night de Dolce & Gabanna",["ALE-0128"],830,1326,"296879d3727b8498986672d5af69002f6f758b9f480bae70f210737dddc72120",255],
  ["Tobacco Oud de Tom Ford",["ALE-0510"],565,1326,"6501f2d2dd3c40c9051406da4c724fac183a1481915c614334553dd352f0f7e2",255],
  ["Tobacco Vanille de Tom Ford",["ALE-0470"],697,1326,"ca49899430d53c3db5068b6f9609bfea3ec91d9afb91f5e30507482a99a89524",255],
  ["Torino21 de Xerjoff",["ALE-0257"],564,1326,"1e5d4fc6f368cdbd2d97e64260dc5e59563b7214f2982d92496f377458778bd9",255],
  ["Town & Country de Clive Christian",["ALE-0149"],505,1326,"65de234c449edae7b239a0043712773c6bb33356540b08546c79e09dd71fe880",255],
  ["Tribecca de Bond Nro 9",["ALE-0137"],819,1326,"433e0b5ea4aca7b66a69dfb9f7a627d5ed2f4345d7c1ef7720a865a2302ab6fe",255],
  ["Uomo de Salvatore Ferragno",["ALE-0163"],763,1326,"8cecd62448d211c3dcd0196295141398ca05e35fddbe1f7a00eb7e7b92071fe1",255],
  ["Valaya Exclusif de Parfums de Marly",["ALE-0066"],635,1326,"21a2b4429179b88f4acb882024a47f212e48cb3c9c934f1de3c6c374d922a206",255],
  ["Valero de Parfums de Marly",["ALE-0366"],748,1326,"bb08f5faa67d2dcad6acb2ba02b821420b36dfe968833c3c37e02349795ae578",255],
  ["Vanilla Candy de Kayali",["ALE-0197"],669,1326,"1ade1eb285df22a9d8b8f6d127cbaf44d1b07adc512f0915ea9eb3670757b08f",255],
  ["Vanilla Candy Rock Sugar de Kayali",["ALE-0239"],669,1326,"1ade1eb285df22a9d8b8f6d127cbaf44d1b07adc512f0915ea9eb3670757b08f",255],
  ["Velvet Iris de Pana Dora",["ALE-0455"],495,1326,"285eef48c91eb1e2663a92cdaae946f5b85d6dcd6cc1fead842c0a9b91db5ca9",255],
  ["Velvet Oriental Musk by Dolce&Gabbana",["ALE-0451"],565,1326,"5534a69cc133f8fabc1d402c3bc4a587c5ea01b878120140fd45cc220eb7f037",255],
  ["Very Good Girl de Carolina Herrera",["ALE-0159"],665,1326,"9d3e69edc3e838555315bf0a4a1110f9fc3700bc89daeb92ce3cd8ee890d2e75",255],
  ["Very Good Girl Glam de Carolina Herrera",["ALE-0080"],704,1326,"d2f7e69924065c064159baee4c867498aceb237478736bf2e1893c9c1020ebbc",255],
  ["Roses Vanille de Mancera",["ALE-0492"],560,1326,"8812d758dc6e3180ab64f124364a6a73d5f45f014278065b24577582d234cb4e",255],
];

test("the additional reference photos are scoped to reviewed IDs and exact names, with true alpha", async () => {
  for (const [reference, ids, width, height, sha, maxAlpha = 255] of approvedBatch) {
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
    assert.deepEqual([m.width, m.height, m.hasAlpha, channels[3].min, channels[3].max], [width, height, true, 0, maxAlpha]);
  }
});

test("Baccarat Eau de Parfum and Extrait never share a thumbnail", () => {
  const edp = { id: "ALE-0209", olfactoryReference: "Baccarat Rouge 540 de Maison Kurkdjian" };
  const extrait = { id: "ALE-0210", olfactoryReference: "Baccarat Rouge 540 Extrait de Maison Kurkdjian" };
  assert.notEqual(getOlfactoryReferenceImage(edp).image, getOlfactoryReferenceImage(extrait).image);
  assert.equal(getOlfactoryReferenceImage({ ...edp, olfactoryReference: extrait.olfactoryReference }), null);
  assert.equal(getOlfactoryReferenceImage({ ...extrait, olfactoryReference: edp.olfactoryReference }), null);
  assert.notEqual(getOlfactoryReferenceImage({ id: "ALE-0364", olfactoryReference: "Side Effects de Initio y Baccarat Rouge 540 de Maison" })?.thumbnail, getOlfactoryReferenceImage(extrait).thumbnail);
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
  "/references/thumbnails/althair.webp": "b7a9cab4cbc11ad965b896b9c1b661c8085157d45c2730c85206bd19b0eabbec",
  "/references/thumbnails/angels-share-anniversary.webp": "97646f4cb6603d0c55f47ce27c8c194086eb5fefcdddaca65cdbf53a8156eb0b",
  "/references/thumbnails/angels-share.webp": "9b5290765ccc4c748a3b4ed67665eb0a4ada8c4a42c962fdc8a152dae6a8782c",
  "/references/thumbnails/angels-share-paradis.webp": "501a08f4ffaa8bfc46d45f2687187706409fc556cc44239f3141a7b412a85018",
  "/references/thumbnails/bleu-de-chanel-parfum.webp": "2ca7ea9e40328e45c2d8ed9aebcb906b383ce26649a16b3a4e467778bb28af55",
  "/references/thumbnails/scandal-pour-homme-absolu.webp": "946cb7ac48b02d78a958e2d3d2be3039ca916d65db5fe45383ac46d1fdabecd8",
  "/references/thumbnails/scandal-pour-homme.webp": "8a7b506665f0f9d189ce26731b5ca5a456234a67d25f620d756bf677eca3e46f",
  "/references/thumbnails/scandal-pour-homme-le-parfum.webp": "80bd95a2afebe7564ea581e3607cbea84023135dc80a5040152a3317e4362ffb",
  "/references/thumbnails/so-scandal.webp": "1f85babbd3d86d2ec51f7c329aff2cb1e3e00bab46713c6eb98f3d87d9cf76df",
  "/references/thumbnails/plum-japonais.webp": "35dc931570aee22ac28fb6c955ab09aa08e571aee2ff3378e740213c7c55d4d7",
  "/references/thumbnails/poison-girl.webp": "1b1b0f3155ef05635c8c099fd3f4a0d590b7543e19f372286b413087493a3145",
  "/references/thumbnails/dylan-purple.webp": "e5b65ccd34d34485cdf5f20a2f8edebf81c9c549569ea39de71fd2491d147a05",
  "/references/thumbnails/prada-l-homme.webp": "baf33bb3e214660ea09d01de56616debd32ef57de1adf38d9cf746dbef4a3fd6",
  "/references/thumbnails/red-tobacco.webp": "de3eee2ed48e3ab0c76ae1ccb7676beb870cc9bc41a12f419faa09048deb73ec",
  "/references/thumbnails/stronger-with-you.webp": "cb6a1fbb5f1993f117752baf01a8cf20e8314e7877df65bb53b66c985aec3213",
  "/references/thumbnails/stronger-with-you-intensely.webp": "db89233d9021a17426d2cc848e3f873fda7df0e8d28d40979612c282f14a116f",
  "/references/thumbnails/symphony.webp": "82f9c688cb484a744e179a7642829d5ed10b5aef8e7b5e90eab763f081db07cd",
  "/references/thumbnails/lost-cherry.webp": "62c3848bb8a4692bb49159eec2ef64850b49a355b2b038ec7630f2f0c0052402",
  "/references/thumbnails/match-point.webp": "71ea3cb718b5747bca6d114194306b5f610fac05bec04236a4c25c6722776a6d",
  "/references/thumbnails/roses-musk.webp": "b172bbc70829b1c47a9ef46994c9381a24d36900f3ca38c923647fa5b5244347",
  "/references/thumbnails/santal-greenery.webp": "412acc9d9f162ad614a32800e4b8a36e8aedcc5796dbda2796c9c5a4cc75df1f",
  "/references/thumbnails/tales-of-amber.webp": "2ddef8dc6f52c0fe5789e61c0f0b1a375319dd3e60e4ab5acbb2eee19cc281fd",
  "/references/thumbnails/terroni.webp": "22dd8d9ffcf1a78f61a9d8f67386ae512741ad7b9cd347a9f226c692f68828ad",
  "/references/thumbnails/the-most-wanted.webp": "2b0bdb6c3b771d939c45fba8b983d006887dfb2cfc41ff0a98cf1f251cdad178",
  "/references/thumbnails/love-dont-be-shy.webp": "256a7db968d978d5a58d7f25d776afcea0c767768c184d7b1c46d11108a52f87",
  "/references/thumbnails/the-only-one-intense.webp": "5ab32c7ebed6e5524025ef8c4f77e0eede420d8a6563ab7117998b7b329f1179",
  "/references/thumbnails/wedding-silk-santal.webp": "f18f086ea89780342e363ae0844c8e9cb3b433960c7a15d3e6687d01683645fe",
  "/references/thumbnails/ultra-male.webp": "5a530449fb0edd62db7f9180227676cfc56fa07be55dbe96b001b4558a0f070e",
  "/references/thumbnails/virgin-island-water.webp": "5c1662d39f4d420c0537c682c0e6095f4726882d799ed731c32ef02262c62d6b",
  "/references/thumbnails/yum-boujee-marshmallow.webp": "46f1e609bca74a2b197b7c4e4c36e487172b27cc3ac86c0ad4d0f40d6dcb322e",
  "/references/thumbnails/212-men.webp": "cf26805415fd918a83c90e26ca0b68ce29d0293fb90ff942dc95882c89161475",
  "/references/thumbnails/212-vip-rose.webp": "ce85638b02f1487244c94f6305b4831fa8ebced02bbe9b7e847809d884dae241",
  "/references/thumbnails/acqua-di-gio-parfum.webp": "b1ce8b6cf9b147cced7f0164d53df514244a5d77b8ca2a62c348ced67b9c7b14",
  "/references/thumbnails/acqua-di-gio-profondo-parfum.webp": "1a87cc0f4090fcdf002c836913b4be379c93930639e71d699eaa673846818a57",
  "/references/thumbnails/aqua-vitae-forte.webp": "13aecc9e6e65c0a7b9127da5abb0940a1a75b77f6217ce8a9998b94b10e6ae47",
  "/references/thumbnails/afternoon-swim.webp": "4ace3d45530e0103ed2c41cb147422ba9daa487874fb9205ff1927ac76a0e17f",
  "/references/thumbnails/allure-homme-sport.webp": "dcbda6fe400d795f231098c6201187f0db27cdadcd939c39375437be8c213f0b",
  "/references/thumbnails/angel-nova.webp": "19bb2c27d3206f42fe00061a6661b5a8cfd71cb7973e386e1ffc07503b69b111",
  "/references/thumbnails/ani.webp": "11370ddb6174b18f19cd044bcf4ff2790fc8da09ed5cc3659bb5d5a0fe67f683",
  "/references/thumbnails/arabians-tonka.webp": "64a4bbe53b8c6478aa795f463ff18d04c65c36029e545bb95290128176c69dc3",
  "/references/thumbnails/atomic-rose.webp": "56db2368417a12110b9303219be0f9bd8ecfa7cec26cf8883757f5e4572dac27",
  "/references/thumbnails/babycat.webp": "af97712d0e0ee767cacaae28ca6f5241809f715763a768ae664dee83de2def20",
  "/references/thumbnails/bad-boy.webp": "0b3e4ccfcc8cff1421008ba3531cef4725fe82fbaca81d0faf12797cd1fc5cfb",
  "/references/thumbnails/goddess.webp": "747fe9389eecb499d53ce628cefa648a7784427ede59b0da038901d5ee8aaa32",
  "/references/thumbnails/good-girl-blush.webp": "db6a6826cedb4f55f995643699cd370a76bde9e29502da246acfe1a333de1942",
  "/references/thumbnails/good-girl.webp": "15229449cc4a16268d0f2cc3627e0a9f3bd3ed4d26f353d7ac6a50f8cd6e9052",
  "/references/thumbnails/dior-homme-intense-2011.webp": "1a26ebbf64954c7a9e5a315d698da64f24fcab0046909d5f6e5278f59a4ec867",
  "/references/thumbnails/sospiro-il-padrino.webp": "753fe2d40ce034378fdf31a2de5be0cb7c5bdfa54ce673a548adae1cc6e4ece2",
  "/references/thumbnails/rabanne-invictus-acqua.webp": "bf29fb8cc71b414bb00c1b8d8d6f0c370422982b3d9d2c7436f7a178480d1777",
  "/references/thumbnails/rabanne-invictus.webp": "7f36a7901d75d11e7749857aca9dafe3b06910116ea53ad923c6af4cac2c75ed",
  "/references/thumbnails/rabanne-invictus-platinum.webp": "ac5da4870e779852293fa24f1dd6231d322319745612ba17930fc36ea4e7bd2f",
  "/references/thumbnails/tiziana-terenzi-kirke.webp": "ba1beb05f719919d66c52c67b1bddfa79d66bd3417f676c7a4e467e7c9c078cc",
  "/references/thumbnails/jean-paul-gaultier-la-belle-le-parfum.webp": "6d44930ec7d70f3cd6d0b7e2a60fbd22d43791a757e9d6cdf286e883424ae0b3",
  "/references/thumbnails/ysl-la-nuit-de-lhomme.webp": "fb13d1a76f69c3447bc200f51b3f717b8a00588c36e0cf5c8ef94791e46d271b",
  "/references/thumbnails/jean-paul-gaultier-le-beau-le-parfum.webp": "cadb0a065c9c8ffcb12667b671cb2b1e594ece95807fb5594fc318c0be670156",
  "/references/thumbnails/jean-paul-gaultier-le-beau-paradise-garden.webp": "b340c654d495f92b5cdd415a7554be1abb5bfaee93a7704905afbd234dd97164",
  "/references/thumbnails/jean-paul-gaultier-le-male.webp": "315fb6dd82878cecf2dab962f25fe4faa2896348173965dede68c77fd6f010a7",
  "/references/thumbnails/jean-paul-gaultier-le-male-essence-de-parfum.webp": "4ccd696582a6894294c24088792390c325d8a1179283a78ae6bf3285ae45d836",
  "/references/thumbnails/jean-paul-gaultier-le-male-le-parfum.webp": "e124ecbcdb3d9c057b4def2a442f4cacd91cbc12f00f82d7295ec761991df926",
  "/references/thumbnails/jean-paul-gaultier-le-beau.webp": "0666e299730dccf2dccb5b4e7e79ee7f287b7c12e7566276a0dc8aee248ef9d3",
  "/references/thumbnails/giardini-di-toscana-bianco-latte.webp": "548917c7ab9f95aac6611cbf33c32a50d9b2b0b5c6b39df641592b70550da22d",
  "/references/thumbnails/tom-ford-bitter-peach.webp": "2bd1c032b5cf72ef910c739a7cb4f1555cd2ca3c24e30aca6ce08a7c53cad9a7",
  "/references/thumbnails/ysl-black-opium-over-red.webp": "5e08e89bc4d2738773ce0e2a8909a391d887f7f22242459afd68cb57b045769f",
  "/references/thumbnails/rabanne-black-xs.webp": "48f1b42daefea0534773225aaac989f98d9002bfb2ab89cbc30e82f090c03a6d",
  "/references/thumbnails/liquides-imaginaires-blanche-bete.webp": "bd4167cdfb9e8306a98e72d256eef80f3b952040558c5987290fc833610428e9",
  "/references/thumbnails/gucci-bloom-intense.webp": "01af492203c93471e1e871abb106ef45fac5b80755c3b65f7da4a1b2e2289107",
  "/references/thumbnails/kilian-blue-moon-ginger-dash.webp": "212df2d580859a497a2f252c13ba382540f4f6c86fc270c6f09f6462e9a2bcfb",
  "/references/thumbnails/ex-nihilo-blue-talisman.webp": "ac1d81e2298a280638144bba29b6f13b1a51f45bd776838f18e4e7eb6f29381d",
  "/references/thumbnails/valentino-born-in-roma-donna-intense.webp": "6a133bde312566e06a4070b68c0926a9faaebb8571cf87abaccfa35eb7e0eaab",
  "/references/thumbnails/valentino-born-in-roma-donna-extradose.webp": "01da8c3456eacf230c4cd7133014a99877f7ae68e178c35cc7499a99dbe85726",
  "/references/thumbnails/valentino-born-in-roma-uomo-extradose.webp": "a42ff5373415748e6ae3f3691d3d91298dc271b5fb0493e4ad66fefa23c728ac",
  "/references/thumbnails/hugo-boss-bottled-elixir.webp": "92a0d7a27e912c9541b89f4d5a6f06ba03211e3836aabb5dd4224f232bfebfc0",
  "/references/thumbnails/ex-nihilo-brompton-immortals.webp": "f30e68aebc4f173d6e160062bcbb3868f303f0dd52b92735b17bc4ea614ea582",
  "/references/thumbnails/khadlaj-brown-choco.webp": "33d86e5196d0b3f28b067cdb4a34636ba3f5f1e1de115d75f07f1be92922081c",
  "/references/thumbnails/burberry-her.webp": "7a3ee3f959f3ed32acdaeac12944cbf78cbd5556ba5416e8319db46c5e6d8fef",
  "/references/thumbnails/burberry-her-elixir.webp": "090e0b3aa00038737e0d5bc004c1c1ccbff86c07012fad2baabd046ca00085af",
  "/references/thumbnails/creed-carmina.webp": "67ba4741f3bca91cfc496f5bb1446052800fa50f81ed4a4446314f14a56873b4",
  "/references/thumbnails/creed-centaurus.webp": "a6c47c94a7ecd813f68f17dc7c199d6478ada56e71723af8b48540d415070812",
  "/references/thumbnails/chanel-chance-eau-tendre.webp": "71ddc397f9d5e156192ae14cc61cee610731271091af831b1f628562a891e52f",
  "/references/thumbnails/tom-ford-cherry-smoke.webp": "966554515a7d0b698c1a941099e1572ffa38f41dcc0c12e30711d11535dad210",
  "/references/thumbnails/chanel-coco-mademoiselle.webp": "72d33a4ce04b1ba2b778419eb77c62601746c238d64784962e4ca54779212162",
  "/references/thumbnails/mancera-coco-vanille.webp": "f50c199c89954e96bf92b3af74c0984ab21957a0ff59ffd63772d679bd8f2457",
  "/references/thumbnails/armani-code-profumo.webp": "7fc70ec0efdd9025fb3586c7d36a2e3b4883a4c5295725f55dcfd03d541a554c",
  "/references/thumbnails/parfums-de-marly-delina.webp": "5b111f89ee34f44a89d65c25b4c11b1452098862973ba987726ff6b36d11b4b0",
  "/references/thumbnails/parfums-de-marly-delina-exclusif.webp": "03c6f3228b4826a0e8951d9e42fb6293f9bbe4586cfae8f4367fb786ab397701",
  "/references/thumbnails/dolce-gabbana-devotion.webp": "4bb6f5e4f0282a8f2ead1c8f527087f3182871e0c771e30b2fe161362454a028",
  "/references/thumbnails/valentino-born-in-roma-donna-green-stravaganza.webp": "309fcc967cc620f568b68ddfadd457fcb82823c90773b9c653e519b4259b7a16",
  "/references/thumbnails/hermes-terre-eau-intense-vetiver.webp": "29c15b9f3c3672ff574a17cb58a31fa291e77cfb9d9a8c2353418f2ed80b93d0",
  "/references/thumbnails/kayali-eden-juicy-apple.webp": "4de2efcf0c3b9df755bfad0cc7433ce6776d12c87a07c17ae1658087ce08c068",
  "/references/thumbnails/montblanc-explorer.webp": "d65b880374aee3e1e54cd5b1e64cf604785b4870e8096efe1aca83090cadf0b9",
  "/references/thumbnails/lancome-la-vie-est-belle.webp": "889fd09c53baa0af6f0256624cc5bc678f8f6c78b270f3089fea1423cb6b434e",
  "/references/thumbnails/parfums-de-marly-layton.webp": "98ed7a7888c5f6681e8b4040567d53a3bd70fc5d7f8abcfee6b8bf10425357d6",
  "/references/thumbnails/ysl-lhomme-ultime.webp": "2e15ce4698c2f0b2bcaad59909412c7eecbaa9527bb5961895087db35135a120",
  "/references/thumbnails/ysl-libre.webp": "bcf4d7fa5e05ca79c0b904bbfb36e453dac011a1a9637aa9b268141261a2bae1",
  "/references/thumbnails/dolce-gabbana-limperatrice.webp": "8ff9cc650a67fb89f323248d3732971982491f9342bdd56d1bb454638da0ec20",
  "/references/thumbnails/bdk-gris-charnel-extrait.webp": "9d58d8b02fec80725830db3758249759e81580c441733dbdc4d359ba99f5d323",
  "/references/thumbnails/givenchy-linterdit.webp": "43bda52c74f391288e20116d70fa15d87f50507a5e213517ef5dd67bec3be2be",
  "/references/thumbnails/clive-christian-l-red-tea-vetiver.webp": "045a515675a0e6aa89ea1af830ffbd57d4fd52b4ce4ba4bb7c6d1a6f8815296a",
  "/references/thumbnails/orto-parisi-megamare.webp": "e937d28f4f0615b99d126cce9874081885f032bcec9dc0c24dc3c25f4907eb20",
  "/references/thumbnails/katy-perry-meow.webp": "76f7df8e285ca55611b7806fe1d59570b50f180af450859a8dd787818f8785a1",
  "/references/thumbnails/creed-millesime-imperial.webp": "5f1e05dc166fe2b4af576ad59b68569e005dc17d5492c76c893e5a2402b5b643",
  "/references/thumbnails/versace-eros-flame.webp": "bfddd785280b10f7d2d316b0d0b4106239ca65cc797b6c9996bde60897becb37",
  "/references/thumbnails/versace-eros-najim.webp": "4a29332f34e1309c95c28193222e02c35de8508fcc28b6d262335bab619ab0cf",
  "/references/thumbnails/rabanne-fame.webp": "d15d975ae366375bd12474bc90415a3ae19a65a81e5987a58eafa8c2c91d59c4",
  "/references/thumbnails/ramon-monegal-flamenco.webp": "265c38abbd80d9abc84e61e853ea9d08aba64beccfd04c144e30344cf3d0bef5",
  "/references/thumbnails/stephane-humbert-lucas-god-of-fire.webp": "7edec85e9733fcee5f40aae828d7d935a43f603618249b7d1c9337f276a6fbd8",
  "/references/thumbnails/maison-francis-kurkdjian-grand-soir.webp": "8662889d24ef7965fcf3a15f6557f5b6f0903466c3715447f458f2d18bdca200",
  "/references/thumbnails/creed-green-irish-tweed.webp": "5413307b42aa9bf979414723c4af6a79b29d8472fe31b7129e5c6acfdf986dfe",
  "/references/thumbnails/gucci-bloom-eau-de-toilette.webp": "7e841ad1af15e26d08626a272ed7b93078bd1c5c24033135b9c2fb94cd2b35a0",
  "/references/thumbnails/nishane-hacivat.webp": "11aca805cb7edac7a7a13ae757e83f99d89d5cb80b8680b5caa5dad0e6b40336",
  "/references/thumbnails/parfums-de-marly-herod.webp": "5bb30ad958047fb998612f20768d67ac4de0bbc45e3d92e57ae2bc555627e4b1",
  "/references/thumbnails/dior-homme-parfum.webp": "c34c46fde0f3d679acb9117a59226b4846567f15c0c4ffd7e90ce6b2ce9f0815",
  "/references/thumbnails/louis-vuitton-mille-feux.webp": "5ef22e4f1e8af8285a248adeab4cce1fde8ece199c1c7a659c1316fee23ab420",
  "/references/thumbnails/rabanne-million-gold-for-her.webp": "3ec63983c22708fa26fdf6c67b9598f49e830e371dfebe315f79e2923e25d81a",
  "/references/thumbnails/dior-miss-dior-rose-n-roses.webp": "b51a9efe9557e37f773ceaf179716ba69cf9e276b0624385f65f68b229c5c915",
  "/references/thumbnails/xerjoff-more-than-words.webp": "8903ec8f97b05288d9acccf508afe2a68a87d4ef590ef42181690363ddd94781",
  "/references/thumbnails/dolce-gabbana-my-devotion-intense.webp": "407bde6f1b36d3f165cfd1142b06c1acf1a3b57498d4b4f58ae49022a78a0402",
  "/references/thumbnails/tom-ford-neroli-portofino.webp": "8323c4f695733bd75ad493f77e4236b302ebbbdba6c9b4ddf310409e850b73ad",
  "/references/thumbnails/tom-ford-noir-extreme.webp": "2a1e1783097d4c8da5dc3aece91119d22cdf0d7a1d7ac1f7943e18fe3bb1f724",
  "/references/thumbnails/fragrance-one-office-for-men.webp": "f42eabc53feb97fa36bfbce24092bdb2c8831253a3e9d18e5c19810818301ed5",
  "/references/thumbnails/tom-ford-ombre-leather.webp": "7ce91d723ea0ff5a766ec125902a1835057cf6312ed118a16dc30c6fa657894c",
  "/references/thumbnails/louis-vuitton-ombre-nomade.webp": "205f7b45ef7910659cf3365a6ea0a03311364e9ddbb67f3544e433430961c6ad",
  "/references/thumbnails/gissah-one-and-only.webp": "9047c2cfdd45dc2acfc5007ade105216f3a865a48131e77a26c61bc739474e24",
  "/references/thumbnails/jacques-bogart-one-man-show.webp": "8606558b4752a5dbac313bb2100148214ce14151a1f3920b9a9e104f87b25dd7",
  "/references/thumbnails/rabanne-one-million.webp": "e374516dc04a8cef8b2112dbd44cbeac6f9f38c88912611fcf3b609bcf2604db",
  "/references/thumbnails/rabanne-one-million-elixir.webp": "9193aec883f991244b7f21cb73927602113f0c937fc528db216f1084da25c610",
  "/references/thumbnails/initio-oud-for-happiness.webp": "2228206824da3323063c01795858444d14c9bce0118e72ea02d17dfff12ed553",
  "/references/thumbnails/maison-crivelli-oud-maracuja.webp": "6d91632a8d8f081106e73f36c6ddf353e1986a4cab7455176b66890193cb2bca",
  "/references/thumbnails/tom-ford-oud-wood.webp": "7bd67e8d9d14260f129e01478b766a99115692816b3fc180e5261a7e6961aa9f",
  "/references/thumbnails/initio-paragon.webp": "81a35d8f198cb724fba0c88bf6e8401dde6dd60ed2639683204052274f6b32e7",
  "/references/thumbnails/parfums-de-marly-pegasus-exclusif.webp": "13b26fced526f5f76cdf460ed99fee8eedbd914c633ff46cc67943cb29b21b01",
  "/references/thumbnails/dior-sauvage-eau-forte.webp": "78662556af18bd38af1eef8811d92e2e3695a7778eee8788186fc2b3057c34d2",
  "/references/thumbnails/dior-sauvage-elixir.webp": "b52f8c9773a543aa667e6f1134a1a086656c6e789fc823f7ae90938b7897a86b",
  "/references/thumbnails/parfums-de-marly-sedley.webp": "02e48820201eb05289a25bf62bf96fb3ce1046bc9b69a58d1f1821c8ff30ea32",
  "/references/thumbnails/initio-side-effect-baccarat-rouge-540-edp.webp": "358d230847b0d576833819c2301c5aa1521e54bd5218a847a97b8aaf65df9a12",
  "/references/thumbnails/creed-silver-mountain-water.webp": "0021d81b3f51b1b907f79a33de26117ac2728d759209b4cf7240e286eab22608",
  "/references/thumbnails/louis-vuitton-stellar-times.webp": "6c568af8eac642cf8a23fdf24123999695c4e8a891cdf57969797aac59e31705",
  "/references/thumbnails/v-canto-stricnina.webp": "5e973ac89e2839d27137b35e111fec5de5ce616e7422f613feb67b3dca561834",
  "/references/thumbnails/borntostandout-sugar-addict.webp": "5373f04d39fbfe7055bf79afbee851ef6bcee02ffc5653a637dc63049cdc2a8d",
  "/references/thumbnails/marc-jacobs-perfect-intense.webp": "60a1bcc53523b38f058d4436cde5458e71c6c49c4af7b2f937914ec17b127b9b",
  "/references/thumbnails/parfums-de-marly-perseus.webp": "95afc264e042ae6136531e01103f7b2007bdbed4ac0df393a3fc6aaea9b26cc4",
  "/references/thumbnails/rabanne-phantom.webp": "7d770669b0c6a52d3a85e30200229f68394ed783d99df1b2e767d04b1bc1be34",
  "/references/thumbnails/rabanne-pure-xs-for-her.webp": "9fc1828c981e4f4ca9a96172499144d110d71e3a9883ce5d4cb19bf6a958a5a8",
  "/references/thumbnails/prada-paradoxe.webp": "d3d2cba72899755a3dc56571bf6a003bcc36124baf5241fbcb596adf479f1684",
  "/references/thumbnails/xerjoff-quattro-pizzi.webp": "7df83b00d995e27dc9e4d89605d1bfd01c36bf26b3a49f43d78417708b059bc6",
  "/references/thumbnails/creed-queen-of-silk.webp": "28c11781cb0b3178f40c4c501aa4f5ae232d619c3af50921d8f95a8695a8d58d",
  "/references/thumbnails/lorenzo-pazzaglia-summer-hammer.webp": "7bfcd1603325f7af4451317da7a51acf7e683bdd045cbcbd98baa9f8d23749ab",
  "/references/thumbnails/ariana-grande-thank-u-next.webp": "4eb2121f437997f634e29015c1f1d904932580144523c9aef85622b34391cb58",
  "/references/thumbnails/penhaligons-the-favourite.webp": "66ca3e38ce5f0eb4b8439bd74d4eb0b36a2710a0c01b2a5edbc80efcccfa9541",
  "/references/thumbnails/dolce-gabbana-the-one-luminous-night.webp": "2e67e32041f8fd0a20f9a97235fbbf91cc273e28146e0290ed8a3e4ba63857c9",
  "/references/thumbnails/tom-ford-tobacco-oud.webp": "b4c2bc5c30cb5bfff9449bb2d936b48959abb623bbe87ba5a57d5c384b8e0ecd",
  "/references/thumbnails/tom-ford-tobacco-vanille.webp": "2db4b626895f7ae94d3de4c99bcfaab191659eed9caeb3601f116a156a8f10af",
  "/references/thumbnails/xerjoff-torino21.webp": "75d0a2fd119afce42b91c4ffd784634d1034141e5cb42137a7a3925d85495f85",
  "/references/thumbnails/clive-christian-town-and-country.webp": "557c3e672378f9cc562e7f256a77d4142b77aed7177738415f81891be345fbc8",
  "/references/thumbnails/bond-no-9-tribeca.webp": "a796a55157ea0f3e845b8a3b88adc81334aa37426baaf1d280c38270452c83fd",
  "/references/thumbnails/ferragamo-uomo.webp": "2ea0e95f1fb6b243eeac71fd53e8bf2b650421c1a6b01cb817ee308242504504",
  "/references/thumbnails/parfums-de-marly-valaya-exclusif.webp": "ea4a683bf6ea711cf6618ea25a2418e801d8554edd76233efe9bfb065e14a0b6",
  "/references/thumbnails/parfums-de-marly-valero.webp": "ec81010f9ed9c2ca69e9c3b063e5ff18a808801c9b687bfca4bf173a002ffe58",
  "/references/thumbnails/kayali-vanilla-candy-rock-sugar-42.webp": "b747656267e0bf28d35287d8c19621979efed0a3971c2d7927f594a5de089cc1",
  "/references/thumbnails/pana-dora-velvet-iris.webp": "56b888e4aa97135edd271d8e941bfd462f2be2f06e626d0f311e5d3e310b8c77",
  "/references/thumbnails/dolce-gabbana-velvet-oriental-musk.webp": "f7df2774661c9099b0e116a0348262739598e78fb6fa0010dc28a8a43da480c8",
  "/references/thumbnails/carolina-herrera-very-good-girl.webp": "c5912996240429d947c28d55876af67a44779e1c922669605d67e6718258a929",
  "/references/thumbnails/carolina-herrera-very-good-girl-glam.webp": "bfbd739348b08b10a92e6a537f5f0574344ee49b7ebec5033142478fdb1ff95e",
  "/references/thumbnails/mancera-roses-vanille.webp": "8b62c8895e83df62e3f03d554e41660816b6acc823adb842fe8859af56cf2dd1",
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


test("December reference photos do not cross variants or assign hidden product IDs", () => {
  const excluded = [
    [
      "ALE-0010",
      "Bleu de Chanel"
    ],
    [
      "ALE-0037",
      "Bleu de Chanel"
    ],
    [
      "ALE-0010",
      "Bleu de Chanel Parfum de Chanel"
    ],
    [
      "ALE-0518",
      "Althair de Marly"
    ],
    [
      "ALE-0390",
      "Scandal By Night de Jean Paul Gaultier"
    ],
    [
      "ALE-0460",
      "Scandal de Jean Paul Gaultier"
    ],
    [
      "ALE-0314",
      "Scandal Pour Homme Absolu de Jean Paul Gaultier"
    ],
    [
      "ALE-0009",
      "So Scandal! de Jean Paul Gaultier"
    ],
    [
      "ALE-0389",
      "So Scandal! de Jean Paul Gaultier"
    ],
    [
      "ALE-0071",
      "Scandal Pour Homme Absolu de Jean Paul Gaultier"
    ],
    [
      "ALE-0078",
      "Scandal Pour Homme de Jean Paul Gaultier"
    ],
    [
      "ALE-0229",
      "Scandal Pour Homme Le Perfum de Jean Paul Gaultier"
    ]
  ];
  for (const [id, olfactoryReference] of excluded) {
    assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
  }
});


test("Stronger With You and Intensely use distinct approved references", () => {
  const original = { id: "ALE-0263", olfactoryReference: "Stronger With You de Armani" };
  const intense = { id: "ALE-0523", olfactoryReference: "Stronger With You Intense de Armani" };
  assert.notEqual(getOlfactoryReferenceImage(original).thumbnail, getOlfactoryReferenceImage(intense).thumbnail);
  assert.equal(getOlfactoryReferenceImage({ ...original, olfactoryReference: intense.olfactoryReference }), null);
  assert.equal(getOlfactoryReferenceImage({ id: "ALE-0522", olfactoryReference: "Stronger With You Amber de Armani" }), null);
});


test("reviewed references stay off hidden records and unmatched Kilian variants", () => {
  const excluded = [
    ["ALE-0017","Lost Cherry de Tom Ford"],
    ["ALE-0280","Lost Cherry de Tom Ford"],
    ["ALE-0503","Lost Cherry de Tom Ford"],
    ["ALE-0016","Roses Musk de Montale"],
    ["ALE-0124","Love Don't Be Shy Extreme by Kilian Paris"],
    ["ALE-0255","Love Don't Be Shy Extreme by Kilian Paris"],
  ];
  for (const [id, olfactoryReference] of excluded) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("Ultra Male accepts only its reviewed per-product spelling", () => {
  for (const [id, olfactoryReference] of [["ALE-0440","Ultra Male de Jean Paul Galtier"]]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
  assert.equal(getOlfactoryReferenceImage({ id: "ALE-0004", olfactoryReference: "Ultra Male Intense de Jean Paul Gaultier" }), null);
  const a = getOlfactoryReferenceImage({ id: "ALE-0004", olfactoryReference: "Ultra Male de Jean Paul Galtier" });
  const b = getOlfactoryReferenceImage({ id: "ALE-0075", olfactoryReference: "Ultra Male Intense de Jean Paul Gaultier" });
  assert.equal(a.thumbnail, b.thumbnail);
});


test("this batch leaves hidden records and crossed Armani variants unmapped", () => {
  const excluded = [
    ["ALE-0457","Angel Nova de Mugler"],
    ["ALE-0143","Acqua di Giò Profondo Parfum de Armani"],
    ["ALE-0177","Acqua di Giò Profondo Parfum de Armani"],
    ["ALE-0251","Acqua di Giò Parfum de Armani"],
    ["ALE-0423","Acqua di Gio Profumo de Armani"],
  ];
  for (const [id, olfactoryReference] of excluded) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Good Girl editions separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0478","Atomic Rose de Initio"],
    ["ALE-0468","Babycat de Yves Saint Laurent"],
    ["ALE-0533","Babycat de Yves Saint Laurent"],
    ["ALE-0205","Goddess de Burberry"],
    ["ALE-0188","Good Girl Blush de Carolina Herrera"],
    ["ALE-0138","Good Girl de Carolina Herrera"],
    ["ALE-0042","Goddess Intense de Burberry"],
    ["ALE-0103","Ani X de Nishane"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Invictus editions separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0319","Invictus de Paco Rabanne"],
    ["ALE-0322","Invictus de Paco Rabanne"],
    ["ALE-0517","Invictus de Paco Rabanne"],
    ["ALE-0286","Kirke de Tiziana Terenzi"],
    ["ALE-0088","Invictus Acqua de Paco Rabanne"],
    ["ALE-0089","Invictus de Paco Rabanne"],
    ["ALE-0060","Invictus de Paco Rabanne"],
    ["ALE-0250","Invictus Platinum de Paco Rabanne"],
    ["ALE-0215","La Belle de Jean Paul Gaultier"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Jean Paul Gaultier editions separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0391","Le Beau Le Parfum de Jean Paul Gaultier"],
    ["ALE-0388","Le Beau de Jean Paul Gaultier"],
    ["ALE-0061","Le Beau Le Parfum de Jean Paul Gaultier"],
    ["ALE-0477","Le Beau Le Parfum de Jean Paul Gaultier"],
    ["ALE-0254","Le Beau de Jean Paul Gaultier"],
    ["ALE-0254","Le Beau Le Perfum de Jean Paul Gaultier"],
    ["ALE-0216","Le Male Elixir de Jean Paul Gaultier"],
    ["ALE-0217","Le Male Le Parfum de Jean Paul Gaultier"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Bloom Intense and Over Red separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0377","Bianco Latte de Giardini Di Toscana"],
    ["ALE-0545","Bianco Latte de Giardini Di Toscana"],
    ["ALE-0495","Black Opium Over Red de Yves Saint Laurent"],
    ["ALE-0535","Blanche Bete de Les Liquides Imaginaires"],
    ["ALE-0297","Bloom Intense de Gucci"],
    ["ALE-0262","Bloom Intense de Gucci"],
    ["ALE-0170","Gucci Bloom de Gucci"],
    ["ALE-0176","Black Opium Le Parfum de Yves Saint Laurent"],
    ["ALE-0184","Pure XS de Paco Rabanne"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Valentino and Ex Nihilo editions separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0020","Blue Talisman de Ex Nihilo"],
    ["ALE-0514","Blue Talisman de Ex Nihilo"],
    ["ALE-0085","Born In Roma Intense Donna de Valentino"],
    ["ALE-0245","Born In Rome Extradose Donna de Valentino"],
    ["ALE-0086","Born In Roma Intense Donna de Valentino"],
    ["ALE-0129","Brompton Immortals Extrait de Parfum Ex Nihilo"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Burberry Her editions and Creed refs separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0312","Carmina de Creed"],
    ["ALE-0298","Coco Mademoiselle de Chanel"],
    ["ALE-0317","Coco Mademoiselle de Chanel"],
    ["ALE-0034","Burberry Her Elixir de Burberry"],
    ["ALE-0198","Burberry Her de Burberry"],
    ["ALE-0195","Centaurus de Creed"],
    ["ALE-0191","Carmina de Creed"],
    ["ALE-0050","Coco Mademoiselle Eau de Parfum Intense de Chanel"],
    ["ALE-0213","Coco Mademoiselle Eau de Parfum Intense de Chanel"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Delina and Devotion editions separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0287","Delina de Marly"],
    ["ALE-0334","Delina de Marly"],
    ["ALE-0466","Delina de Marly"],
    ["ALE-0481","Delina de Marly"],
    ["ALE-0337","Delina Exclusif de Marly"],
    ["ALE-0367","Delina Exclusif de Marly"],
    ["ALE-0467","Devotion de Dolce&Gabbana"],
    ["ALE-0038","Delina Exclusif de Marly"],
    ["ALE-0246","Delina de Marly"],
    ["ALE-0123","Devotion de Dolce&Gabbana"],
    ["ALE-0196","My Devotion Intense de Dolce & Gabanna"],
    ["ALE-0513","Terre d’Hermès de Hermès"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Gris Charnel Extrait and Layton editions separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0302","Layton de Parfums de Marly"],
    ["ALE-0081","Layton de Parfums de Marly"],
    ["ALE-0421","Layton de Parfums de Marly"],
    ["ALE-0315","Libre de Yves Saint Laurent"],
    ["ALE-0249","La Vie Est Belle Intensément de Lancome"],
    ["ALE-0405","Gris Charnel de BDK Parfums"],
    ["ALE-0236","Layton Exclusif de Parfums de Marly"],
    ["ALE-0488","Libre Intense de Yves Saint Laurent"],
    ["ALE-0140","Eden Juice Apple de Kayali"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps L’Interdit, Meow, and Atlas references separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0035","L’Interdit Rouge de Givenchy"],
    ["ALE-0153","L’Interdit Intense de Givenchy"],
    ["ALE-0057","Purr de Katy Perry"],
    ["ALE-0026","Silver Mountain Water de Creed"],
    ["ALE-0408","Megamare de Orto Parisi"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Eros and Gucci Bloom variants separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0431","God of Fire de Stéphane Humbert Lucas 777"],
    ["ALE-0508","God of Fire de Stéphane Humbert Lucas 777"],
    ["ALE-0242","God of Fire de Stéphane Humbert Lucas 777"],
    ["ALE-0300","Green Irish Tweed de Creed"],
    ["ALE-0185","Eros Flame de Versace"],
    ["ALE-0248","Eros Najim de Versace"],
    ["ALE-0202","Fame Intense de Paco Rabanne"],
    ["ALE-0262","Gucci Bloom de Gucci"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Dior Homme Parfum and Intense 2011 separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0416","Homme de Dior"],
    ["ALE-0416","Homme Intense 2011 de Dior"],
    ["ALE-0168","Dior Homme Parfum de Dior"],
    ["ALE-0472","Dior Homme Parfum de Dior"],
    ["ALE-0244","Hacivat X de Nishane"],
    ["ALE-0055","Million Gold For Her Intense de Rabanne"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("batch keeps Devotion and both Ombre references separate and does not assign hidden IDs", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0291","Ombre Leather de Tom Ford"],
    ["ALE-0323","Ombre Leather de Tom Ford"],
    ["ALE-0458","Ombre Leather de Tom Ford"],
    ["ALE-0484","Ombre Nomade de Louis Vuitton"],
    ["ALE-0123","Devotion de Dolce&Gabbana"],
    ["ALE-0196","My Devotion Intense de Dolce & Gabanna"],
    ["ALE-0194","Ombre Nomade de Louis Vuitton"],
    ["ALE-0141","Ombre Leather de Tom Ford"],
    ["ALE-0068","Noir Extreme Parfum de Tom Ford"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("1 Million editions and explicitly unpublished references stay separate", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0480","Oud for Happines de Initio"],
    ["ALE-0053","Oud Maracuja de Maison Crivelli"],
    ["ALE-0374","Oud Maracuja de Maison Crivelli"],
    ["ALE-0461","Oud Wood de Tom Ford"],
    ["ALE-0453","Paragon de Initio"],
    ["ALE-0497","Pegasus Exclusif de Marly"],
    ["ALE-0115","One Million Elixir de Paco Rabanne"],
    ["ALE-0151","One Million Elixir de Paco Rabanne"],
    ["ALE-0169","One Million de Paco Rabanne"],
    ["ALE-0418","One Million Lucky de Paco Rabanne"],
    ["ALE-0189","Oud For Greatness de Initio"],
    ["ALE-0127","Pegasus de Marly"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("Sauvage editions and explicitly unpublished references stay separate", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0520","Sedley de Parfums de Marly"],
    ["ALE-0425","Silver Mountain Water de Creed"],
    ["ALE-0226","Sauvage Eau Forte de Dior"],
    ["ALE-0227","Sauvage Elixir de Dior"],
    ["ALE-0226","Sauvage de Dior"],
    ["ALE-0227","Sauvage de Dior"],
    ["ALE-0026","Silver Mountain Water de Creed"],
    ["ALE-0364","Baccarat Rouge 540 Extrait de Maison Kurkdjian"],
    ["ALE-0364","Side Effect de Initio"],
    ["ALE-0364","Side Effect de Initio y Baccarat Rouge 540 Extrait de Parfum de Maison Francis Kurkdjian"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("Perfume flankers and unpublished products stay separate", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0489","Perseus de Marly"],
    ["ALE-0443","Phantom de Paco Rabanne"],
    ["ALE-0496","Phantom de Paco Rabanne"],
    ["ALE-0283","Queen of Silk de Creed"],
    ["ALE-0130","Pegasus Exclusif de Marly"],
    ["ALE-0158","Phantom Parfum de Paco Rabanne"],
    ["ALE-0199","Perfect de Marc Jacobs"],
    ["ALE-0156","Paradoxe Intense de Prada"],
    ["ALE-0156","Paradoxe de Prada"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("Thank U Next, The One and Tobacco reference variants stay separate", () => {
  for (const [id, olfactoryReference] of [
    ["ALE-0397","Thank U Next 2.0 de Ariana Grande"],
    ["ALE-0128","The One de Dolce & Gabanna"],
    ["ALE-0510","Tobacco Vanille de Tom Ford"],
    ["ALE-0470","Tobacco Oud de Tom Ford"],
    ["ALE-0257","Torino22 de Xerjoff"],
  ]) assert.equal(getOlfactoryReferenceImage({ id, olfactoryReference }), null, id);
});


test("Verified Valaya and Kayali editions do not assign hidden products or other editions", () => {
  for(const [id,olfactoryReference] of [["ALE-0372","Tribecca de Bond Nro 9"],["ALE-0066","Valaya de Marly"],["ALE-0197","Vanilla | 28 de Kayali"],["ALE-0366","Perseus de Marly"],["ALE-0163","Uomo Signature de Salvatore Ferragamo"]]) assert.equal(getOlfactoryReferenceImage({id,olfactoryReference}),null,id);
});


test("Montaigne Vainilla uses Roses Vanille; Coco Vanille stays on its original fiches", () => {
  assert.equal(getOlfactoryReferenceImage({id:"ALE-0492",olfactoryReference:"Coco Vanille de Mancera"}),null);
  assert.equal(getOlfactoryReferenceImage({id:"ALE-0119",olfactoryReference:"Roses Vanille de Mancera"}),null);
  for(const id of ["ALE-0186","ALE-0222"]) assert.equal(getOlfactoryReferenceImage({id,olfactoryReference:"Coco Vanille de Mancera"})?.name,"Coco Vanille");
});
