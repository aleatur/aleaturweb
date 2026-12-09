import { useEffect, useRef, useState } from "react";
import { DEFAULT_HOME, LANDING_SECTIONS, validateHome } from "../data/admin-content.js";
import { categoryOptions } from "./model.js";
import { photoUrl } from "./model.js";
import { Modal } from "./Modal.jsx";

const sectionLabels = { hero: "Presentación principal", categories: "Categorías", featured: "Destacados" };

function OrderButtons({ index, length, onMove, name }) {
  return <span className="admin-order-buttons"><button type="button" className="text-button" aria-label={`Subir ${name}`} onClick={() => onMove(index, -1)} disabled={index === 0}>↑</button><button type="button" className="text-button" aria-label={`Bajar ${name}`} onClick={() => onMove(index, 1)} disabled={index === length - 1}>↓</button></span>;
}

function moveItem(items, index, direction) {
  const next = [...items];
  [next[index], next[index + direction]] = [next[index + direction], next[index]];
  return next;
}

export function HomeEditor({ config, products, projectionError, photos = [], busy, onSave, onDirty }) {
  const [value, setValue] = useState(() => structuredClone(config ?? DEFAULT_HOME));
  const [selected, setSelected] = useState(() => {
    const featured = products.filter((product) => product.publish && Number.isFinite(product.priority)).sort((left, right) => left.priority - right.priority).slice(0, 6).map((product) => product.id);
    return Array.from({ length: 6 }, (_, index) => featured[index] ?? "");
  });
  const originalSelection = useRef([...selected]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [preview, setPreview] = useState(false);
  const [guidePreview, setGuidePreview] = useState(false);
  const [mobile, setMobile] = useState(false);
  const frame = useRef(null);
  const initial = useRef(JSON.stringify({ value, selected }));
  useEffect(() => { onDirty?.(JSON.stringify({ value, selected }) !== initial.current); }, [value, selected, onDirty]);
  const set = (section, key, next) => { setValue((current) => ({ ...current, [section]: { ...current[section], [key]: next } })); setSaved(false); };
  const landingSections = value.sections.filter((section) => LANDING_SECTIONS.includes(section));
  const moveLandingSection = (position, direction) => {
    const from = value.sections.indexOf(landingSections[position]);
    const to = value.sections.indexOf(landingSections[position + direction]);
    setValue((current) => ({ ...current, sections: moveItem(current.sections, from, to - from) }));
    setSaved(false);
  };
  const enabled = products.filter((product) => product.publish);
  const previewProducts = enabled.map((product) => {
    const photo = photos.find((item) => item.id === product.id);
    return { ...product, priority: selected.includes(product.id) ? (selected.indexOf(product.id) + 1) * 10 : null, avif: `/products/${product.id}.avif`, webp: `/products/${product.id}.webp`, ...(photo ? { previewSrc: photoUrl(photo.fileId) } : {}) };
  }).sort((left, right) => left.brand.localeCompare(right.brand, "es", { sensitivity: "base" }) || left.name.localeCompare(right.name, "es", { sensitivity: "base" }));
  const previewCategories = categoryOptions.map(([code, label]) => ({ code, label, count: previewProducts.filter((product) => product.category === code).length })).filter((category) => category.count > 0);
  const sendPreview = () => frame.current?.contentWindow?.postMessage({ type: "aleatur-admin-preview", content: { config: value, products: previewProducts, categories: previewCategories, error: projectionError } }, location.origin);
  useEffect(() => {
    if (!preview) return;
    const ready = (event) => { if (event.source === frame.current?.contentWindow && event.origin === location.origin && event.data?.type === "aleatur-admin-preview-ready") sendPreview(); };
    window.addEventListener("message", ready);
    return () => window.removeEventListener("message", ready);
  }, [preview, value, selected, products, photos]);
  const submit = async (event) => {
    event.preventDefault(); setError(""); setSaved(false);
    try {
      validateHome(value);
      const ids = selected.filter(Boolean);
      if (new Set(ids).size !== ids.length) throw new Error("Un perfume puede aparecer una sola vez en la portada.");
      await onSave(value, ids, JSON.stringify(selected) !== JSON.stringify(originalSelection.current));
      setSaved(true);
    } catch (failure) { setError(failure.message); }
  };
  return (
    <section className="admin-section" aria-labelledby="admin-home-title">
      <header className="admin-section-heading"><div><h1 id="admin-home-title">Portada</h1><p>Elegí las fragancias y el contenido de inicio.</p></div><button type="button" className="button button-outline" onClick={() => setPreview(true)}>Vista previa</button></header>
      {projectionError && <p className="admin-error" role="alert">{projectionError} Completá la ficha antes de revisar la portada.</p>}
      <form onSubmit={submit} className="admin-form">
        <section className="admin-panel"><h2>Perfumes de portada</h2><p className="admin-hint">Esta selección fija es el respaldo. La portada pública rota los productos marcados en Web → PORTADA de Sheets. El primero de este respaldo es la imagen principal.</p><div className="admin-fields">
          {selected.map((id, index) => <label key={index}>{index === 0 ? "Perfume principal" : `Destacado ${index}`}<select value={id} onChange={(event) => { setSelected((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item)); setSaved(false); }}><option value="">Sin seleccionar</option>{enabled.map((product) => <option key={product.id} value={product.id} disabled={selected.includes(product.id) && product.id !== id}>{product.id} · {product.name}</option>)}</select></label>)}
        </div></section>
        <section className="admin-panel"><h2>Presentación principal</h2><div className="admin-fields">
          <label className="admin-field-wide">Título<input maxLength={180} value={value.hero.title} onChange={(event) => set("hero", "title", event.target.value)} required /></label>
          <p className="admin-field-wide admin-hint">La bajada se calcula con la cantidad de perfumes publicados.</p>
          <label>Texto del botón<input maxLength={80} value={value.hero.buttonLabel} onChange={(event) => set("hero", "buttonLabel", event.target.value)} /></label>
          <label>Destino del botón<input value={value.hero.buttonHref} maxLength={400} onChange={(event) => set("hero", "buttonHref", event.target.value)} placeholder="/catalogo" /></label>
        </div></section>
        <section className="admin-panel"><h2>Secciones de la portada</h2><div className="admin-order-list">{landingSections.map((key, index) => <div className="admin-order-row" key={key}><label className="admin-check"><input type="checkbox" checked={!value.hiddenSections.includes(key)} onChange={(event) => { setValue((current) => ({ ...current, hiddenSections: event.target.checked ? current.hiddenSections.filter((item) => item !== key) : [...current.hiddenSections, key] })); setSaved(false); }} />{sectionLabels[key]}</label><OrderButtons index={index} length={landingSections.length} name={sectionLabels[key]} onMove={moveLandingSection} /></div>)}</div></section>
        <section className="admin-panel"><h2>Categorías</h2><label>Título<input maxLength={140} value={value.categories.title} onChange={(event) => set("categories", "title", event.target.value)} /></label><div className="admin-order-list">{value.categories.order.map((code, index) => <div className="admin-order-row" key={code}><label className="admin-check"><input type="checkbox" checked={!value.categories.hidden.includes(code)} onChange={(event) => set("categories", "hidden", event.target.checked ? value.categories.hidden.filter((item) => item !== code) : [...value.categories.hidden, code])} />{categoryOptions.find(([id]) => id === code)?.[1] ?? code}</label><OrderButtons index={index} length={value.categories.order.length} name={code} onMove={(position, direction) => set("categories", "order", moveItem(value.categories.order, position, direction))} /></div>)}</div></section>
        <section className="admin-panel"><h2>Destacados</h2><div className="admin-fields"><label>Título<input value={value.featured.title} maxLength={140} onChange={(event) => set("featured", "title", event.target.value)} /></label><label>Enlace al catálogo<input value={value.featured.linkLabel} maxLength={80} onChange={(event) => set("featured", "linkLabel", event.target.value)} /></label></div></section>
        <section className="admin-panel"><h2>Cómo comprar</h2><label>Título<input value={value.purchase.title} maxLength={140} onChange={(event) => set("purchase", "title", event.target.value)} /></label>{value.purchase.steps.map((step, index) => <div key={index} className="admin-fields admin-step-fields"><label>Paso {index + 1}<input value={step.title} maxLength={100} onChange={(event) => set("purchase", "steps", value.purchase.steps.map((item, position) => position === index ? { ...item, title: event.target.value } : item))} /></label><label>Descripción<textarea rows={2} value={step.description} maxLength={400} onChange={(event) => set("purchase", "steps", value.purchase.steps.map((item, position) => position === index ? { ...item, description: event.target.value } : item))} /></label></div>)}</section>
        <section className="admin-panel"><h2>Ayuda por WhatsApp</h2><p className="admin-hint">Se muestra en la página Cómo comprar.</p><div className="admin-fields"><label className="admin-field-wide">Título<input value={value.contact.title} maxLength={140} onChange={(event) => set("contact", "title", event.target.value)} /></label><label className="admin-field-wide">Texto<textarea rows={2} value={value.contact.description} maxLength={400} onChange={(event) => set("contact", "description", event.target.value)} /></label><label>Texto del botón<input value={value.contact.buttonLabel} maxLength={80} onChange={(event) => set("contact", "buttonLabel", event.target.value)} /></label></div></section>
        {error && <p className="admin-error" role="alert">{error}</p>}{saved && <p className="admin-success" role="status">Portada guardada en el borrador.</p>}
        <div className="admin-form-actions"><button className="button" disabled={busy}>{busy ? "Guardando…" : "Guardar portada en borrador"}</button><button type="button" className="button button-outline" onClick={() => setPreview(true)}>Vista previa</button></div>
      </form>
      {preview && <Modal className="admin-preview-dialog" labelledBy="admin-preview-title" onClose={() => setPreview(false)}>
        <header className="admin-dialog-header">
          <h2 id="admin-preview-title">Vista previa {guidePreview ? "de Cómo comprar" : "de la portada"}</h2>
          <div className="admin-inline-actions">
            <button className="text-button" onClick={() => setGuidePreview(!guidePreview)}>{guidePreview ? "Ver portada" : "Ver Cómo comprar"}</button>
            <button className="text-button" onClick={() => setMobile(!mobile)}>{mobile ? "Ver escritorio" : "Ver celular"}</button>
            <button className="text-button" onClick={() => setPreview(false)}>Cerrar</button>
          </div>
        </header>
        <iframe ref={frame} className={mobile ? "admin-site-preview mobile" : "admin-site-preview"} title={guidePreview ? "Vista previa de Cómo comprar" : "Vista previa de inicio"} src={guidePreview ? "/admin/preview?pagina=como-comprar" : "/admin/preview"} onLoad={sendPreview} />
      </Modal>}
    </section>
  );
}
