import imageWidths from "../data/product-image-widths.json";
import gallery from "../data/product-gallery.json";
import { productDisplayName } from "../data/product-names.js";

// Lazy images use their rendered width. Fallbacks follow the CSS grids; the
// mobile transition allows room for a classic scrollbar to avoid undersizing.
const imageSizes = {
  catalog: "(max-width: 456px) calc((100vw - 44px) / 2), (max-width: 560px) calc((100vw - 56px) / 3), (max-width: 760px) calc((100vw - 60px) / 2), (max-width: 820px) 350px, (max-width: 1312px) calc((100vw - 136px) / 4), 294px",
  hero: "(max-width: 432px) calc(100vw - 32px), (max-width: 560px) 400px, (max-width: 760px) calc((100vw - 72px) / 2.05), (max-width: 820px) 336px, (max-width: 1000px) calc((100vw - 104px) / 2.05), (max-width: 1087px) calc((100vw - 144px) / 2.05), 460px",
  detail: "(max-width: 700px) min(calc(100vw - 56px), calc(clamp(180px, 28svh, 264px) - 24px)), min(580px, calc((100vw - 104px) / 2), calc(54svh - 32px))",
  selection: "(max-width: 820px) 72px, 88px",
  zoom: "min(800px, 72vh, calc(100vw - 50px))",
};

export function ProductImage({ product, priority = false, context = "catalog" }) {
  const alt = `${productDisplayName(product)} de ${product.brand}`;
  if (typeof product.previewSrc === "string" && /^\/api\/admin\?action=photo&fileId=[A-Za-z0-9_-]{10,128}$/.test(product.previewSrc)) {
    const width = Number.isInteger(product.previewWidth) && product.previewWidth > 0 ? product.previewWidth : 800;
    const height = Number.isInteger(product.previewHeight) && product.previewHeight > 0 ? product.previewHeight : 800;
    const alpha = product.previewAlpha !== false;
    return (
      <picture className={`gallery-picture gallery-${context}`} data-alpha={alpha || undefined} style={{ backgroundColor: alpha ? "transparent" : "#ffffff", "--source-width": `${width}px`, "--source-height": `${height}px`, "--detail-height": `${Math.min(500, height)}px` }}>
        <img src={product.previewSrc} alt={alt} width={width} height={height} loading={priority ? "eager" : "lazy"} decoding="async" />
      </picture>
    );
  }
  const slotContext = context === "featured" ? "catalog" : context;
  const image = gallery[product.image];
  if (image) {
    const ratio = image.width / image.height;
    const [, maximumWidth, maximumHeight] = image.sizes.at(-1);
    const catalogInset = image.alpha ? 24 : 6;
    const mobileCatalogInset = image.alpha ? 16 : 6;
    const heroInset = image.alpha ? 36 : 6;
    // The image itself occupies only the fitted photographic area. Lazy auto
    // sizing therefore requests pixels for the bottle, not the surrounding tile.
    const fit = (width, height) => `min(${width}, calc((${height}) * ${ratio}))`;
    const slots = {
      catalog: `(max-width: 560px) ${fit(`calc((100vw - 44px) / 2 - ${mobileCatalogInset}px)`, `(100vw - 44px) / 2 - ${mobileCatalogInset}px`)}, (max-width: 820px) ${fit(`calc((min(100vw - 40px, 720px) - 20px) / 2 - ${catalogInset}px)`, `(min(100vw - 40px, 720px) - 20px) / 2 - ${catalogInset}px`)}, (max-width: 1312px) ${fit(`calc((100vw - 136px) / 4 - ${catalogInset}px)`, `(100vw - 136px) / 4 - ${catalogInset}px`)}, ${fit(`calc((min(100vw - 64px, 1248px) - 48px) / 5 - ${catalogInset}px)`, `${252 - catalogInset}px`)}`,
      hero: `(max-width: 560px) ${fit(`calc(100vw - ${32 + heroInset}px)`, `min(${260 - heroInset}px, 100vw - ${32 + heroInset}px)`)}, ${fit(`min(${460 - heroInset}px, calc(100vw - ${32 + heroInset}px))`, `${400 - heroInset}px`)}`,
      detail: `(max-width: 700px) ${fit("calc(100vw - 56px)", "clamp(180px, 28svh, 264px) - 24px")}, ${fit("min(612px, calc((100vw - 104px) / 2))", `min(${Math.min(500, maximumHeight)}px, 54svh) - 32px`)}`,
      selection: `(max-width: 820px) ${fit("66px", "66px")}, ${fit("82px", "82px")}`,
      zoom: `${fit(`min(${maximumWidth}px, calc(100vw - 50px))`, `min(${maximumHeight}px, 72vh)`)}`,
    };
    const slot = slots[slotContext] ?? slots.catalog;
    const sizes = priority ? slot : `auto, ${slot}`;
    const srcSet = (format) => image.sizes.map(([edge, width]) => `/products/gallery/${product.image}-${edge}.${format} ${width}w`).join(", ");
    return <picture className={`gallery-picture gallery-${context}`} data-alpha={image.alpha || undefined} style={{ backgroundColor: image.alpha ? "transparent" : image.background ?? "#ffffff", "--source-width": `${maximumWidth}px`, "--source-height": `${maximumHeight}px`, "--detail-height": `${Math.min(500, maximumHeight)}px` }}>
      <source srcSet={srcSet("avif")} sizes={sizes} type="image/avif" />
      <img src={product.webp} srcSet={srcSet("webp")} sizes={sizes} alt={alt} width={image.width} height={image.height} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" />
    </picture>;
  }
  const widths = imageWidths[product.image] ?? [800];
  const candidates = context === "detail" || context === "zoom" || context === "hero" ? widths : widths.filter((width) => width <= 800);
  const srcSet = (format) => candidates.map((width) => `${width === 800 ? `/products/${product.image}.${format}` : `/products/responsive/${product.image}-${width}.${format}`} ${width}w`).join(", ");
  const slot = imageSizes[slotContext] ?? imageSizes.catalog;
  const sizes = priority ? slot : `auto, ${slot}`;
  return (
    <picture>
      <source srcSet={srcSet("avif")} sizes={sizes} type="image/avif" />
      <img
        src={product.webp}
        srcSet={srcSet("webp")}
        sizes={sizes}
        alt={alt}
        width="800"
        height="800"
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
      />
    </picture>
  );
}
