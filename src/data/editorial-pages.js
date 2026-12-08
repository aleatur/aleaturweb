const ARAB_PERFUME_BRANDS = new Set(["afnan", "al haramain", "armaf", "lattafa", "maison alhambra", "rasasi"]);
const normalize = (value) => value.normalize("NFD").replace(/\p{Diacritic}|['’]/gu, "").trim().toLowerCase();

export const editorialPages = {
  "/perfumes-arabes": {
    title: "Perfumes árabes | Aleatur Perfumes",
    heading: "Perfumes árabes",
    description: "Explorá una selección de perfumes árabes en Aleatur. Compará familias, notas y referencias olfativas y consultá disponibilidad por WhatsApp.",
    intro: "Si ya sabés qué tipo de perfume te gusta, empezá por la familia olfativa y las notas de cada ficha. Si venís por un perfume de referencia, tomalo como orientación: no significa que las dos fragancias sean iguales.",
    includes: (product) => product.category === "PERFUMES" && ARAB_PERFUME_BRANDS.has(normalize(product.brand)),
    related: "/guia/hawas-kobra-vs-hawas-malibu",
  },
  "/brumas-victorias-secret": {
    title: "Brumas Victoria’s Secret | Aleatur Perfumes",
    heading: "Brumas Victoria’s Secret",
    description: "Encontrá las brumas Victoria’s Secret del catálogo de Aleatur. Compará volumen, familia y notas disponibles en cada ficha.",
    intro: "Usá las notas para elegir entre perfiles más florales, frutales o dulces. Las fichas muestran los datos disponibles para cada bruma; las presentaciones con brillo se distinguen cuando el nombre indica Shimmer.",
    includes: (product) => product.category === "BODY_MISTS" && normalize(product.brand) === "victorias secret",
    related: "/perfumes-arabes",
  },
  "/guia/hawas-kobra-vs-hawas-malibu": {
    title: "Hawas Kobra vs. Hawas Malibu de Rasasi | Aleatur",
    heading: "Hawas Kobra vs. Hawas Malibu",
    description: "Compará Hawas Kobra y Hawas Malibu de Rasasi por notas, familia y concentración, con los datos de las fichas de Aleatur.",
    intro: "Comparten marca y nombre de línea, pero no son la misma fragancia. Leé la salida para comparar la primera impresión y las notas de fondo para orientarte sobre el perfil que queda en piel. No damos por sentadas la duración ni la proyección.",
    includes: (product) => ["ALE-0252", "ALE-0254"].includes(product.id),
    comparison: true,
    related: "/perfumes-arabes",
  },
};

export const editorialRoutes = Object.keys(editorialPages);
export const getEditorialPage = (route) => Object.hasOwn(editorialPages, route) ? editorialPages[route] : null;
