import { problem } from "./drafts.mjs";
import { readPreviewImage } from "./github.mjs";

export function approvedPreviewImage({ id, draft, liveProducts, gallery, imageWidths, revision }) {
  if (typeof id !== "string" || id.length !== 8 || !/^ALE-[0-9]{4}$/.test(id)) throw problem(400, "El producto de la vista previa es inválido.");
  const change = draft.products.find((product) => product.id === id);
  if (liveProducts.some((product) => product.id === id && product.publish) || !change?.after?.publish || change.after.image !== id) {
    throw problem(404, "La foto no corresponde a un alta del borrador.");
  }
  if (draft.photos.some((photo) => photo.id === id)) throw problem(409, "La foto del borrador cambió. Volvé a abrir la vista previa.");
  if (typeof revision !== "string" || revision.length !== 40 || !/^[a-f0-9]{40}$/.test(revision)) throw problem(503, "No se pudo identificar la versión de la foto aprobada.");
  const image = gallery[id];
  if (image) {
    if (!Array.isArray(image.sizes) || !image.sizes.length || image.sizes.some((size) => !Array.isArray(size) || size.length !== 3 || size.some((value) => !Number.isSafeInteger(value) || value < 1))) {
      throw problem(503, "La foto aprobada no tiene un tamaño válido para la vista previa.");
    }
    const sizes = [...image.sizes].sort((left, right) => left[0] - right[0]);
    const size = sizes.find((item) => item[0] >= 1056) ?? sizes.at(-1);
    return { id, path: `public/products/gallery/${id}-${size[0]}.webp`, revision };
  }
  if (imageWidths[id]?.includes(800)) return { id, path: `public/products/${id}.webp`, revision };
  throw problem(404, "Este producto todavía no tiene una foto aprobada para la vista previa.");
}

export async function readApprovedPreviewImage(options, readImage = readPreviewImage) {
  const selected = approvedPreviewImage(options);
  try { return await readImage(selected); } catch {
    throw problem(503, "No se pudo cargar la foto aprobada. Revisá la conexión del panel con GitHub y volvé a abrir la vista previa.");
  }
}
