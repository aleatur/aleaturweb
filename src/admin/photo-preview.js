export function fullPhotoCrop(image) {
  return { left: 0, top: 0, width: image.naturalWidth, height: image.naturalHeight };
}

export function validPhotoCrop(image, crop) {
  return Boolean(image && crop && ["left", "top", "width", "height"].every((key) => Number.isInteger(crop[key])) &&
    crop.left >= 0 && crop.top >= 0 && crop.width > 0 && crop.height > 0 &&
    crop.left + crop.width <= image.naturalWidth && crop.top + crop.height <= image.naturalHeight);
}

export function photoFrameSize(crop, maximum) {
  const scale = Math.min(1, maximum / Math.max(crop.width, crop.height));
  return { width: Math.max(1, Math.round(crop.width * scale)), height: Math.max(1, Math.round(crop.height * scale)) };
}

// Match the publishing worker's clear-pixel and visible-product thresholds.
export function examinePhotoAlpha(pixels, width, height) {
  let clear = 0, subject = false, edge = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = pixels[(y * width + x) * 4 + 3];
      if (alpha >= 192) subject = true;
      if (alpha <= 32) {
        clear++;
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) edge++;
      }
    }
  }
  if (!subject) return "empty";
  if (!clear) return "opaque";
  if (!edge || clear < width * height * 0.005) return "limited";
  return "transparent";
}

export function inspectPhotoCrop(image, crop, createCanvas = () => document.createElement("canvas")) {
  if (!validPhotoCrop(image, crop)) return null;
  try {
    const canvas = createCanvas();
    const { width, height } = photoFrameSize(crop, 256);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, crop.left, crop.top, crop.width, crop.height, 0, 0, width, height);
    return examinePhotoAlpha(ctx.getImageData(0, 0, width, height).data, width, height);
  } catch {
    return "unknown";
  }
}

export const supportsNativeBackground = (alpha) => alpha === "transparent" || alpha === "limited";

export function maySavePhoto({ alpha, kind, reason, confirmed, backgroundConfirmed }) {
  if (!confirmed || !alpha || alpha === "empty") return false;
  if (kind === "native") return supportsNativeBackground(alpha);
  return kind === "photograph" && Boolean(reason.trim()) && backgroundConfirmed;
}
