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

export function getOlfactoryReferenceImage(product) {
  return yslMenProducts.has(product.id) && product.olfactoryReference === yslMen.reference ? yslMen : null;
}
