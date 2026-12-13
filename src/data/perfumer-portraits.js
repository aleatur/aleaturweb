import { reviewedImageLookup } from "./reviewed-image.js";

const daliaIzem = { name: "Dalia Izem", file: "dalia-izem.webp" };

// Bind each portrait to a reviewed catalog ID and the published Catálogo → REFERENCIA value.
const approvedPortraits = [
  ["ALE-0094", { ...daliaIzem, reference: "Perfumista Dalia Izem" }],
  ["ALE-0553", { name: "Alex Lee", file: "alex-lee.webp", reference: "Creado por el perfumista Alex Lee" }],
  ["ALE-0554", { name: "Quentin Bisch", file: "quentin-bisch.webp", reference: "Creado por el perfumista Quentin Bisch" }],
  ["ALE-0555", {
    name: "Ebraheem Alsamadi",
    file: "ebraheem-alsamadi.webp",
    label: "Colaboración creativa",
    reference: "Creación original de la marca en colaboración con Ebraheem Alsamadi.",
  }],
  ["ALE-0557", { name: "Arturetto Landi", file: "arturetto-landi.webp", reference: "Creado por el perfumista Arturetto Landi" }],
  ["ALE-0559", {
    name: "Nisrine Bouazzaoui Grillié",
    file: "nisrine-bouazzaoui-grillie.webp",
    reference: "La Nariz detrás de esta fragrancia es Nisrine Bouazzaoui",
  }],
  ["ALE-0560", { name: "Nanako Ogi", file: "nanako-ogi.webp", reference: "La Nariz detrás de esta fragrancia es Nanako Ogi" }],
  ["ALE-0562", { ...daliaIzem, reference: "La Nariz detrás de esta fragrancia es Dalia Izem" }],
  ["ALE-0564", { name: "Paul Guerlain", file: "paul-guerlain.webp", reference: "La Nariz detrás de esta fragrancia es Paul Guerlain." }],
  ["ALE-0565", {
    name: "Jordi Fernández y Gaël Montero",
    file: "jordi-fernandez-gael-montero.webp",
    label: "Perfumistas",
    reference: "Fue creada por Jordi Fernández y Gaël Montero",
    wide: true,
  }],
  ["ALE-0567",{"name":"Dalia Izem","file":"dalia-izem.webp","reference":"Perfumista: Dalia Izem"}],
  ["ALE-0569",{"name":"Nanako Ogi","file":"nanako-ogi.webp","reference":"Perfumista: Nanako Ogi"}],
  ["ALE-0574",{"name":"Shinichiro Oba","file":"shinichiro-oba.webp","reference":"Perfumista: Shinichiro Oba"}],
];

export const getPerfumerPortrait = reviewedImageLookup(approvedPortraits.map(([id, { name, file, label = "Perfumista", reference, wide = false }]) => [
  id,
  Object.freeze({ name, label, reference, wide, thumbnail: `/references/portraits/${file}`, thumbnailWidth: wide ? 100 : 48 }),
]));
