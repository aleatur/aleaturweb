import { useState } from "react";
import { categoryOptions } from "./model.js";
import { sameValue } from "./model.js";
import { Modal } from "./Modal.jsx";

export function ProductEditor({ product, isNew, live, busy, onSave, onClose }) {
  const [value, setValue] = useState({ ...product });
  const [error, setError] = useState("");
  const set = (key, next) => setValue((current) => ({ ...current, [key]: next }));
  const close = () => { if (busy) return; if (!sameValue(product, value) && !window.confirm("Hay cambios sin guardar en esta ficha. ¿Cerrar y descartarlos?")) return; onClose(); };
  const optionalFields = [
    ["presentation", "Presentación", 120],
    ["concentration", "Concentración", 120],
    ["olfactoryFamily", "Familia olfativa", 160],
  ];
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    const next = { ...value, id: value.id.trim(), brand: value.brand.trim(), name: value.name.trim() };
    if (!/^ALE-\d{4}$/.test(next.id)) { setError("Usá un código con la estructura ALE-0000."); return; }
    if (!next.name || !next.brand) { setError("Completá el nombre y la marca."); return; }
    try { await onSave(next); } catch (failure) { setError(failure.message); }
  };
  return (
    <Modal className="admin-editor admin-dialog" labelledBy="admin-product-title" onClose={close}>
        <header className="admin-dialog-header">
          <div><p className="eyebrow">{isNew ? "Nuevo producto" : product.id}</p><h2 id="admin-product-title">{isNew ? "Agregar al catálogo" : product.name}</h2></div>
          <button type="button" className="text-button" onClick={close} disabled={busy}>Cerrar</button>
        </header>
        <form onSubmit={submit} className="admin-form">
          <div className="admin-fields">
            <label>Código<input autoFocus={isNew} value={value.id} readOnly={!isNew} onChange={(event) => set("id", event.target.value.toUpperCase())} required pattern="ALE-[0-9]{4}" maxLength={8} /></label>
            <label>Marca<input value={value.brand} onChange={(event) => set("brand", event.target.value)} required maxLength={120} /></label>
            <label className="admin-field-wide">Nombre en la web<input autoFocus={!isNew} value={value.name} onChange={(event) => set("name", event.target.value)} required maxLength={180} /></label>
            <label className="admin-field-wide">Nombre en el catálogo maestro<input value={value.masterName ?? value.name} onChange={(event) => set("masterName", event.target.value)} required maxLength={180} /></label>
            <label>Categoría<select value={value.category} onChange={(event) => set("category", event.target.value)}>{categoryOptions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            <label>Orden en portada<input type="number" min={1} step={1} value={value.priority ?? ""} onChange={(event) => set("priority", event.target.value === "" ? null : Number(event.target.value))} /><span className="admin-hint">El primer producto ordenado ocupa la imagen principal.</span></label>
            {optionalFields.map(([key, label, limit]) => <label key={key}>{label}<input value={value[key] ?? ""} maxLength={limit} onChange={(event) => set(key, event.target.value)} /></label>)}
            <label className="admin-field-wide">Descripción<textarea rows={4} maxLength={1200} value={value.description ?? ""} onChange={(event) => set("description", event.target.value)} /></label>
            <label className="admin-field-wide">Notas olfativas<textarea rows={3} maxLength={600} value={value.notes ?? ""} onChange={(event) => set("notes", event.target.value)} /></label>
          </div>
          <label className="admin-check"><input type="checkbox" checked={value.publish} onChange={(event) => set("publish", event.target.checked)} />Publicar este producto</label>
          <p className="admin-hint">{live ? "La ficha está en línea. Los cambios se aplican al publicar el borrador." : "Antes de publicarlo, elegí una foto desde Fotos."}</p>
          {error && <p className="admin-error" role="alert">{error}</p>}
          <footer className="admin-dialog-actions"><button type="button" className="button button-outline" onClick={close} disabled={busy}>Cancelar</button><button className="button" disabled={busy}>{busy ? "Guardando…" : "Guardar en borrador"}</button></footer>
        </form>
    </Modal>
  );
}
