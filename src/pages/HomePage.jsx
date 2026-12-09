import { ArrowRight, ArrowUpRight } from "@phosphor-icons/react";
import { ContactSection } from "../components/ContactSection.jsx";
import { ProductCard } from "../components/ProductCard.jsx";
import { ProductImage } from "../components/ProductImage.jsx";
import { PurchaseSection } from "../components/PurchaseSection.jsx";
import { categories, products } from "../data/products.js";
import home from "../data/home.generated.json";
import { resolveHomeProducts, validateHome } from "../data/admin-content.js";

export function HomePage({ config = home, catalogProducts = products, catalogCategories = categories, productSelection, loadingProducts = false } = {}) {
  const content = validateHome(config);
  const { hero: featuredProduct, featured: homeFeatured } = productSelection ?? resolveHomeProducts(catalogProducts);
  const wideOnlyFeaturedIndex = homeFeatured.length === 5 ? (productSelection?.wideOnlyFeaturedIndex ?? 4) : -1;
  const perfumeCount = catalogCategories.find((category) => category.code === "PERFUMES")?.count ?? 0;
  // The advertised threshold must be strictly below the actual count.
  const roundedPerfumeCount = Math.floor((perfumeCount - 1) / 10) * 10;
  const perfumeSummary = roundedPerfumeCount > 0
    ? `Catálogo con más de ${roundedPerfumeCount.toLocaleString("es-AR")} perfumes`
    : `Catálogo con ${perfumeCount} ${perfumeCount === 1 ? "perfume" : "perfumes"}`;
  const visibleCategories = content.categories.order
    .filter((code) => !content.categories.hidden.includes(code))
    .map((code) => catalogCategories.find((category) => category.code === code))
    .filter(Boolean);

  if (!featuredProduct) {
    return (
      <>
        <section className="not-found section" id="inicio" aria-labelledby="empty-catalog-title">
          <div className="shell">
            <p className="eyebrow">Aleatur</p>
            <h1 id="empty-catalog-title">Estamos preparando el catálogo.</h1>
            <p>Mientras tanto, escribinos y te ayudamos a encontrar lo que buscás.</p>
            <a className="button button-primary" href="#contacto">Contactanos</a>
          </div>
        </section>
        {!content.hiddenSections.includes("purchase") && <PurchaseSection content={content.purchase} />}
        {!content.hiddenSections.includes("contact") && <ContactSection content={content.contact} />}
      </>
    );
  }

  const sections = {
    hero: (
      <section className="hero" id="inicio" aria-labelledby="hero-title" key="hero">
        <div className="shell hero-grid">
          <div className="hero-copy">
            <h1 id="hero-title">{content.hero.title}</h1>
            {perfumeCount > 0 && <p className="hero-intro">{perfumeSummary}</p>}
            <a className="button button-primary hero-button" href={content.hero.buttonHref}>
              {content.hero.buttonLabel}
            </a>
          </div>

          {loadingProducts ? (
            <div className="hero-media hero-media-placeholder" aria-hidden="true"><div className="gallery-picture" /></div>
          ) : <figure className="hero-media">
            <a href={`/producto/${featuredProduct.id}`} aria-label={`Ver ${featuredProduct.name} de ${featuredProduct.brand}`}>
              <ProductImage product={featuredProduct} context="hero" priority />
            </a>
            <figcaption>
              <a href={`/producto/${featuredProduct.id}`}>
                <span><small>{featuredProduct.brand}</small><span className="product-display-name">{featuredProduct.name}</span></span>
                <ArrowUpRight size={22} aria-hidden="true" />
              </a>
            </figcaption>
          </figure>}
        </div>
      </section>
    ),
    categories: visibleCategories.length > 0 && (
      <section className="category-section section" aria-labelledby="category-title" key="categories">
        <div className="shell">
          <h2 id="category-title">{content.categories.title}</h2>
          <div className="category-grid">
            {visibleCategories.map((category) => (
              <a className="category-card" href={`/catalogo?categoria=${category.code}`} key={category.code}>
                <strong>{category.label}</strong>
                <span>{category.count} {category.count === 1 ? "producto" : "productos"}</span>
                <ArrowUpRight size={20} aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      </section>
    ),
    featured: homeFeatured.length > 0 && (
      <section className="featured section" aria-labelledby="featured-title" key="featured">
        <div className="shell">
          <header className="section-heading">
            <h2 id="featured-title">{content.featured.title}</h2>
            <a className="text-link" href="/catalogo">{content.featured.linkLabel}<ArrowRight size={18} aria-hidden="true" /></a>
          </header>
          {loadingProducts ? (
            <div className="product-grid featured-grid" aria-hidden="true">
              {Array.from({ length: 5 }, (_, index) => <div className="featured-product-placeholder" key={index} />)}
            </div>
          ) : <div className="product-grid featured-grid">
            {homeFeatured.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                imageContext="featured"
                className={index === wideOnlyFeaturedIndex ? "featured-wide-only" : undefined}
              />
            ))}
          </div>}
        </div>
      </section>
    ),
    purchase: <PurchaseSection content={content.purchase} key="purchase" />,
    contact: <ContactSection content={content.contact} key="contact" />,
  };
  return (
    <>{content.sections.filter((section) => !content.hiddenSections.includes(section)).map((section) => sections[section])}</>
  );
}
