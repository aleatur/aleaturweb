import { useState } from "react";
import { adminRequest } from "./api.js";

const labels = { volume: "Volumen", audience: "Público", olfactoryFamily: "Familia olfativa", olfactoryReference: "Referencia olfativa", notes: "Notas olfativas" };
const pageSize = 20;
const value = (text) => text || "No se muestra";

export function EditorialReview({ busy, version, onPublish }) {
  const [review, setReview] = useState(null);
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const preview = async () => {
    setPending(true); setError(""); setNotice(""); setReview(null); setPage(0);
    try { setReview({ ...await adminRequest("editorial-preview"), version }); }
    catch (failure) { setError(failure.message); }
    finally { setPending(false); }
  };
  const stale = review && review.version !== version;
  const publish = async () => {
    if (!review?.changes.length || stale) return;
    setPending(true); setError(""); setNotice("");
    try {
      const { release } = await onPublish({ version: review.version, token: review.token });
      setReview(null);
      if (release.status !== "failed") setNotice("Publicación iniciada. Podés seguirla en el historial.");
    } catch (failure) {
      setError(failure.message);
      if (failure.status === 409) setReview(null);
    } finally { setPending(false); }
  };
  const count = review?.changes.length ?? 0;
  return <section className="admin-panel" aria-labelledby="editorial-review-title">
    <h2 id="editorial-review-title">Fichas desde Sheets</h2>
    <p>Traé volumen, público, familia, referencia y notas de la pestaña Catálogo. Solo se actualizan perfumes que ya están en la tienda. Los campos vacíos se dejan de mostrar.</p>
    <p className="admin-hint">No modifica la planilla, la visibilidad, las fotos, la portada ni el borrador.</p>
    <button className="button button-outline" disabled={busy || pending} onClick={preview}>{pending && !review ? "Consultando Sheets…" : "Revisar cambios de Sheets"}</button>
    {notice && <p role="status" className="admin-success">{notice}</p>}
    {error && <p role="alert" className="admin-error">{error}</p>}
    {review && !count && <p role="status">Las fichas publicadas ya coinciden con Sheets.</p>}
    {count > 0 && <>
      <p role="status"><strong>{count === 1 ? "1 ficha con cambios" : `${count} fichas con cambios`}</strong></p>
      {review.changes.slice(page * pageSize, (page + 1) * pageSize).map(({ id, name, fields }) =>
        <article className="admin-change" key={id}><header><strong>{name}</strong><span>{id}</span></header>
          <dl>{fields.map(({ key, before, after }) => <div key={key}><dt>{labels[key]}</dt>
            <dd><span className="admin-old-value">{value(before)}</span><span aria-hidden="true"> → </span><strong>{value(after)}</strong></dd>
          </div>)}</dl>
        </article>)}
      {count > pageSize && <nav className="admin-pagination" aria-label="Páginas de cambios en fichas">
        <p>{page * pageSize + 1}–{Math.min((page + 1) * pageSize, count)} de {count}</p>
        <button className="text-button" disabled={page === 0} onClick={() => setPage((previous) => previous - 1)}>Anterior</button>
        <button className="text-button" disabled={(page + 1) * pageSize >= count} onClick={() => setPage((previous) => previous + 1)}>Siguiente</button>
      </nav>}
      {stale && <p role="status">El borrador cambió. Volvé a revisar Sheets.</p>}
      <div className="admin-form-actions"><button className="button" disabled={busy || pending || stale} onClick={publish}>Publicar solo estos datos</button></div>
    </>}
  </section>;
}
