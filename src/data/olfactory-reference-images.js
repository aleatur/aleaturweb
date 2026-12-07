// A photo is explicitly approved for these product IDs and this exact Sheet value.
const yslMen = Object.freeze({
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
];
const imageByProductId = new Map([...yslMenProducts].map((id) => [id, yslMen]));

for (const { ids, ...record } of approvedReferences) {
  const image = Object.freeze(record);
  for (const id of ids) imageByProductId.set(id, image);
}

export function getOlfactoryReferenceImage(product) {
  const image = imageByProductId.get(product?.id);
  return image && product.olfactoryReference === image.reference ? image : null;
}
