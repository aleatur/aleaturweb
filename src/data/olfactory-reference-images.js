function referenceImage(record) {
  return Object.freeze({ ...record, thumbnail: record.image.replace("/references/", "/references/thumbnails/") });
}

// A photo is explicitly approved for these product IDs and this exact Sheet value.
const yslMen = referenceImage({
  reference: "YSL Men de Yves Saint Laurent",
  name: "YSL Men",
  brand: "Yves Saint Laurent",
  image: "/references/ysl-men.webp",
  width: 312,
  height: 640,
});
const yslMenProducts = new Set(["ALE-0002", "ALE-0074", "ALE-0150", "ALE-0232"]);

const approvedReferences = [
  {
    reference: "Erba Pura de Xerjoff",
    name: "Erba Pura",
    brand: "Xerjoff",
    image: "/references/erba-pura.webp",
    width: 252,
    height: 550,
    ids: ["ALE-0025","ALE-0083","ALE-0235"],
  },
  {
    reference: "Le Male Elixir de Jean Paul Gaultier",
    name: "Le Male Elixir",
    brand: "Jean Paul Gaultier",
    image: "/references/le-male-elixir.webp",
    width: 284,
    height: 638,
    ids: ["ALE-0005","ALE-0007","ALE-0041","ALE-0192","ALE-0264"],
  },
  {
    reference: "Oud For Greatness de Initio",
    name: "Oud For Greatness",
    brand: "Initio",
    image: "/references/oud-for-greatness.webp",
    width: 514,
    height: 936,
    ids: ["ALE-0013","ALE-0032","ALE-0059","ALE-0139"],
  },
  {
    reference: "Yum Pistachio Gelato 33 de Kayali",
    name: "Yum Pistachio Gelato 33",
    brand: "Kayali",
    image: "/references/yum-pistachio-gelato-33.webp",
    width: 554,
    height: 1082,
    ids: ["ALE-0036","ALE-0117","ALE-0146","ALE-0240"],
  },
  {
    reference: "Aventus de Creed",
    name: "Aventus",
    brand: "Creed",
    image: "/references/aventus.webp",
    width: 526,
    height: 904,
    ids: ["ALE-0028","ALE-0039","ALE-0174","ALE-0258"],
  },
  {
    reference: "Imagination de Louis Vuitton",
    name: "Imagination",
    brand: "Louis Vuitton",
    image: "/references/imagination.webp",
    width: 448,
    height: 1072,
    ids: ["ALE-0023","ALE-0126","ALE-0252"],
  },
  {
    reference: "My Way de Giorgio Armani",
    name: "My Way",
    brand: "Giorgio Armani",
    image: "/references/my-way.webp",
    width: 560,
    height: 1048,
    ids: ["ALE-0003","ALE-0148","ALE-0221"],
  },
  {
    reference: "Santal 33 de Le Labo",
    name: "Santal 33",
    brand: "Le Labo",
    image: "/references/santal-33.webp",
    width: 408,
    height: 938,
    ids: ["ALE-0087","ALE-0090"],
  },
  {
    reference: "Sauvage de Dior",
    name: "Sauvage",
    brand: "Dior",
    image: "/references/sauvage.webp",
    width: 292,
    height: 666,
    ids: ["ALE-0049","ALE-0079","ALE-0131","ALE-0225"],
  },
  {
    reference: "Tygar de Bvlgari",
    name: "Tygar",
    brand: "Bvlgari",
    image: "/references/tygar.webp",
    width: 410,
    height: 1126,
    ids: ["ALE-0077","ALE-0401"],
  },
  {
    reference: "Baccarat Rouge 540 de Maison Kurkdjian",
    name: "Baccarat Rouge 540",
    brand: "Maison Kurkdjian",
    image: "/references/baccarat-rouge-540-edp.webp",
    width: 642,
    height: 1084,
    ids: ["ALE-0045","ALE-0048","ALE-0209","ALE-0233"],
  },
  {
    reference: "Baccarat Rouge 540 Extrait de Maison Kurkdjian",
    name: "Baccarat Rouge 540 Extrait",
    brand: "Maison Kurkdjian",
    image: "/references/baccarat-rouge-540-extrait.webp",
    width: 634,
    height: 910,
    ids: ["ALE-0210"],
  },
  {
    reference: "Wild Vetiver de Creed",
    name: "Wild Vetiver",
    brand: "Creed",
    image: "/references/wild-vetiver.webp",
    width: 506,
    height: 910,
    ids: ["ALE-0547"],
  },
  {
    reference: "Woman de Ralph Lauren",
    name: "Woman",
    brand: "Ralph Lauren",
    image: "/references/woman-ralph-lauren.webp",
    width: 1158,
    height: 1582,
    ids: ["ALE-0030"],
  },
  {
    reference: "XJ 1861 Naxos de Xerjoff",
    name: "XJ 1861 Naxos",
    brand: "Xerjoff",
    image: "/references/naxos.webp",
    width: 422,
    height: 938,
    ids: ["ALE-0265"],
  },
  {
    reference: "Y Elixir de Yves Saint Laurent",
    name: "Y Elixir",
    brand: "Yves Saint Laurent",
    image: "/references/y-elixir.webp",
    width: 438,
    height: 938,
    ids: ["ALE-0152"],
  },
];
const imageByProductId = new Map([...yslMenProducts].map((id) => [id, yslMen]));

for (const { ids, ...record } of approvedReferences) {
  const image = referenceImage(record);
  for (const id of ids) imageByProductId.set(id, image);
}

export function getOlfactoryReferenceImage(product) {
  const image = imageByProductId.get(product?.id);
  return image && product.olfactoryReference === image.reference ? image : null;
}
