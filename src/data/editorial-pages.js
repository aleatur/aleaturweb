const ARAB_PERFUME_BRANDS = new Set(["afnan", "al haramain", "armaf", "lattafa", "maison alhambra", "rasasi"]);
const normalize = (value) => value.normalize("NFD").replace(/\p{Diacritic}|['’]/gu, "").trim().toLowerCase();

export const editorialPages = {
  "/perfumes-arabes": {
    title: "Perfumes árabes | Aleatur Perfumes",
    heading: "Perfumes árabes",
    description: "Explorá una selección de perfumes árabes en Aleatur. Compará familias, notas y referencias olfativas y consultá disponibilidad por WhatsApp.",
    intro: "Si ya sabés qué tipo de perfume te gusta, empezá por la familia olfativa y las notas de cada ficha. Si venís por un perfume de referencia, tomalo como orientación: no significa que las dos fragancias sean iguales.",
    includes: (product) => product.category === "PERFUMES" && ARAB_PERFUME_BRANDS.has(normalize(product.brand)),
    related: "/brumas-victorias-secret",
  },
  "/brumas-victorias-secret": {
    title: "Brumas Victoria’s Secret | Aleatur Perfumes",
    heading: "Brumas Victoria’s Secret",
    description: "Encontrá las brumas Victoria’s Secret del catálogo de Aleatur. Compará volumen, familia y notas disponibles en cada ficha.",
    intro: "Usá las notas para elegir entre perfiles más florales, frutales o dulces. Las fichas muestran los datos disponibles para cada bruma; las presentaciones con brillo se distinguen cuando el nombre indica Shimmer.",
    includes: (product) => product.category === "BODY_MISTS" && normalize(product.brand) === "victorias secret",
    related: "/perfumes-arabes",
  },
};

export const editorialRoutes = Object.keys(editorialPages);
export const getEditorialPage = (route) => Object.hasOwn(editorialPages, route) ? editorialPages[route] : null;
