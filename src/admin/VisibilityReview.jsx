import { Modal } from "./Modal.jsx";
import { releaseRunning, sheetsReleaseStatus } from "./model.js";

export function VisibilityReview({ plan, release, refreshed, busy, blocked, onClose, onSend, onRetry, onHistory, error, onRefresh }) {
  const complete = release?.status === "complete";
  const index = plan.index + Number(complete);
  const current = plan.batches[index];
  const running = release && releaseRunning(release);
  const retry = release?.status === "failed" || (running && Date.now() - new Date(release.updatedAt ?? release.createdAt).getTime() > 10 * 60 * 1000);
  const actionable = !release || complete;
  const done = complete && !current;
  const webStatus = { deploying: "Desplegando", verifying: "Verificando", complete: "En línea", failed: "No confirmada" };
  const count = plan.batches.reduce((n, batch) => n + batch.length, 0);
  return <Modal className="admin-dialog" labelledBy="admin-visibility-title" onClose={onClose}>
    <h2 id="admin-visibility-title">Publicar solo visibilidad</h2>
    <p>{count} {count === 1 ? "ficha seleccionada" : "fichas seleccionadas"}. No se publicarán fotos, cambios de portada ni otros campos del borrador.</p>
    <p>Tandas: {plan.batches.map((batch) => batch.length).join(" + ")}. Cada tanda se confirma por separado después de verificar la anterior.</p>
    {release && <div className="admin-panel admin-visibility-progress" role="status"><strong>Tanda {plan.index + 1} de {plan.batches.length}</strong>
      <span>Sheets: {sheetsReleaseStatus(release)}</span><span>Web: {webStatus[release.status] ?? "Pendiente"}</span>
      {release.error && <p className="admin-error">{release.error}</p>}</div>}
    {error && <div role="alert" className="admin-error"><p>{error}</p><button className="text-button" onClick={onRefresh}>Actualizar datos</button></div>}
    {done && <p className="admin-success">Todas las tandas quedaron en línea.</p>}
    {current && actionable && <><h3>Tanda {index + 1} de {plan.batches.length}</h3>
      <p>{current.filter((item) => item.publish).length} para publicar · {current.filter((item) => !item.publish).length} para ocultar.</p>
      {current.some((item) => !item.publish) && <p className="admin-hint">Al ocultar una ficha destacada, dejará de aparecer en la portada. La configuración de portada no cambia.</p>}
      <ul className="admin-visibility-items">{current.map((item) => <li key={item.id}><strong>{item.id}</strong> · {item.name} → {item.publish ? "Publicar" : "Ocultar"}</li>)}</ul>
      {blocked && <p className="admin-error" role="alert">Cambió el catálogo o el borrador. Descartá las tandas que faltan y volvé a revisar la selección.</p>}
      {complete && !refreshed && !blocked && <p role="status">Esperando el catálogo actualizado antes de habilitar la siguiente tanda…</p>}
    </>}
    <div className="admin-form-actions">
      {current && actionable && <button className="button" disabled={busy || blocked || !refreshed} onClick={() => onSend(index)}>Confirmar tanda {index + 1}</button>}
      {retry && <button className="button" disabled={busy} onClick={() => onRetry(release.id)}>Reintentar misma tanda</button>}
      {release && <button className="button button-outline" onClick={onHistory}>Ver historial</button>}
      <button className="button button-outline" onClick={onClose}>{done || running ? "Cerrar" : "Volver al catálogo"}</button>
    </div>
  </Modal>;
}
