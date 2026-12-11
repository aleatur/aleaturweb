import { useRef, useState } from "react";
import { adminRequest } from "./api.js";
import { Modal } from "./Modal.jsx";

const labels = { category: "Categoría de la tienda", volume: "Volumen", audience: "Público", olfactoryFamily: "Familia olfativa", olfactoryReference: "Referencia olfativa", notes: "Notas olfativas", concentration: "Concentración", description: "Descripción" };
const pageSize = 20;
const value = (text) => text || "No se muestra";

function FieldChanges({ fields }) {
  return <dl>{fields.map(({ key, before, after }) => <div key={key}><dt>{labels[key]}</dt>
    <dd><span className="admin-old-value"><span className="sr-only">En la tienda: </span>{value(before)}</span>
      <span aria-hidden="true"> → </span><strong><span className="sr-only">En Sheets: </span>{value(after)}</strong></dd>
  </div>)}</dl>;
}

export function EditorialReview({ busy, version, onPublish }) {
  const [review, setReview] = useState(null);
  const [chosen, setChosen] = useState(new Set());
  const [confirm, setConfirm] = useState(false);
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestLock = useRef(false);
  const preview = async () => {
    if (requestLock.current || busy) return;
    requestLock.current = true;
    setPending("review"); setError(""); setNotice(""); setReview(null); setPage(0); setChosen(new Set()); setConfirm(false);
    try { setReview({ ...await adminRequest("editorial-preview"), version }); }
    catch (failure) { setError(failure.message); }
    finally { setPending(""); requestLock.current = false; }
  };
  const count = review?.changes.length ?? 0;
  const selected = review?.changes.filter(({ id }) => chosen.has(id)) ?? [];
  const remaining = count - selected.length;
  const cleared = selected.reduce((total, { fields }) => total + fields.filter(({ before, after }) => before && !after).length, 0);
  const stale = review && review.version !== version;
  const blocked = Boolean(busy || pending || stale);
  const pick = (id, checked) => setChosen((current) => {
    const next = new Set(current);
    if (checked) next.add(id);
    else next.delete(id);
    return next;
  });
  const publish = async () => {
    if (requestLock.current || blocked || !selected.length) return;
    requestLock.current = true;
    setConfirm(false); setPending("publish"); setError(""); setNotice("");
    try {
      const { release } = await onPublish({ version: review.version, items: selected.map(({ id, token }) => ({ id, token })) });
      setReview(null); setChosen(new Set());
      if (release.status === "failed") setError("La publicación necesita un reintento. Revisá el motivo en el historial.");
      else {
        const result = release.status === "complete"
          ? `La actualización de ${selected.length} ${selected.length === 1 ? "ficha" : "fichas"} está verificada en la tienda.`
          : `Se inició la publicación de ${selected.length} ${selected.length === 1 ? "ficha" : "fichas"}. Seguí el resultado en el historial.`;
        setNotice(result + (remaining ? ` Quedan ${remaining} ${remaining === 1 ? "ficha pendiente" : "fichas pendientes"} para una próxima revisión de Sheets.` : ""));
      }
    } catch (failure) {
      setError(failure.message);
      if (failure.status === 409) { setReview(null); setChosen(new Set()); }
    } finally { setPending(""); requestLock.current = false; }
  };
  return <section className="admin-panel admin-editorial-review" aria-labelledby="editorial-review-title">
    <h2 id="editorial-review-title">Fichas desde Sheets</h2>
    <p>Revisá los datos de la pestaña Catálogo, incluida la concentración cuando corresponda. Elegí las fichas que querés actualizar en la tienda.</p>
    <button className="button button-outline" disabled={!!busy || !!pending} onClick={preview}>{pending === "review" ? "Consultando Sheets…" : "Revisar cambios de Sheets"}</button>
    {notice && <p role="status" className="admin-success">{notice}</p>}
    {pending === "publish" && <p role="status">Iniciando publicación de las fichas elegidas…</p>}
    {error && <p role="alert" className="admin-error">{error}</p>}
    {review && !count && <p role="status">Las fichas publicadas ya coinciden con Sheets.</p>}
    {count > 0 && <>
      <div className="admin-editorial-controls">
        <p role="status"><strong>{count === 1 ? "1 ficha con cambios" : `${count} fichas con cambios`}</strong> · {selected.length} {selected.length === 1 ? "elegida" : "elegidas"} · {remaining} {remaining === 1 ? "pendiente" : "pendientes"}</p>
        <div className="admin-inline-actions">
          <button className="text-button" disabled={blocked || selected.length === count} onClick={() => setChosen(new Set(review.changes.map(({ id }) => id)))}>Elegir todas las fichas ({count})</button>
          <button className="text-button" disabled={blocked || !selected.length} onClick={() => setChosen(new Set())}>Quitar selección</button>
        </div>
      </div>
      {review.changes.slice(page * pageSize, (page + 1) * pageSize).map(({ id, name, brand, fields }) =>
        <article className="admin-change" key={id}>
          <header><label className="admin-check admin-editorial-choice"><input type="checkbox" aria-label={`Elegir ${name}${brand ? ` de ${brand}` : ""} (${id})`} checked={chosen.has(id)} disabled={blocked} onChange={(event) => pick(id, event.target.checked)} />
            <span><strong>{name}</strong><small>{brand ? `${brand} · ` : ""}{id}</small></span>
          </label></header>
          <FieldChanges fields={fields} />
        </article>)}
      {count > pageSize && <nav className="admin-pagination" aria-label="Páginas de cambios en fichas">
        <p>{page * pageSize + 1}–{Math.min((page + 1) * pageSize, count)} de {count}</p>
        <button className="text-button" disabled={page === 0} onClick={() => setPage((previous) => previous - 1)}>Anterior</button>
        <button className="text-button" disabled={(page + 1) * pageSize >= count} onClick={() => setPage((previous) => previous + 1)}>Siguiente</button>
      </nav>}
      {stale && <p role="status">El borrador cambió. Volvé a revisar Sheets antes de publicar.</p>}
      <div className="admin-form-actions"><button className="button" disabled={blocked || !selected.length} onClick={() => setConfirm(true)}>Revisar {selected.length} {selected.length === 1 ? "ficha elegida" : "fichas elegidas"}</button></div>
    </>}
    {confirm && <Modal className="admin-dialog admin-editorial-confirm" labelledBy="admin-editorial-confirm-title" onClose={() => setConfirm(false)}>
      <h2 id="admin-editorial-confirm-title">Revisar fichas elegidas</h2>
      <p>Vas a actualizar {selected.length} {selected.length === 1 ? "ficha" : "fichas"} en la tienda. {remaining ? `Quedan ${remaining} ${remaining === 1 ? "ficha pendiente" : "fichas pendientes"} para otra publicación.` : "Elegiste todas las fichas con cambios."}</p>
      {cleared > 0 && <p className="admin-photo-warning">Se {cleared === 1 ? "quitará 1 campo" : `quitarán ${cleared} campos`} de las fichas porque {cleared === 1 ? "está vacío" : "están vacíos"} en Sheets. Los valores se muestran como «No se muestra» abajo.</p>}
      <div className="admin-editorial-confirm-items">{selected.map(({ id, name, brand, fields }) => <article className="admin-change" key={id}>
        <header><div><strong>{name}</strong><p className="admin-hint">{brand ? `${brand} · ` : ""}{id}</p></div></header>
        <FieldChanges fields={fields} />
      </article>)}</div>
      {stale && <p className="admin-error" role="alert">El borrador cambió. Volvé a revisar Sheets antes de publicar.</p>}
      <div className="admin-dialog-actions"><button className="button button-outline" onClick={() => setConfirm(false)}>Volver a elegir</button>
        <button className="button" disabled={blocked || !selected.length} onClick={publish}>Publicar {selected.length} {selected.length === 1 ? "ficha" : "fichas"}</button>
      </div>
    </Modal>}
  </section>;
}
