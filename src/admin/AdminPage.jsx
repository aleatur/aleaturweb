import { useCallback, useEffect, useRef, useState } from "react";
import { adminRequest } from "./api.js";
import { canRetryRelease, categoryOptions, effectiveProducts, emptyDraft, filterProducts, nextProductId, releaseLabels, releaseNeedsRecovery, releaseRunning, sameValue, updateProduct, visibilityCandidates, visibilityBatches, sheetsReleaseStatus } from "./model.js";
import { ProductEditor } from "./ProductEditor.jsx";
import { PhotoEditor } from "./PhotoEditor.jsx";
import { HomeEditor } from "./HomeEditor.jsx";
import { EditorialReview } from "./EditorialReview.jsx";
import { VisibilityReview } from "./VisibilityReview.jsx";
import { Modal } from "./Modal.jsx";
import PreviewPage from "./PreviewPage.jsx";
import { applyProductChanges } from "../data/admin-content.js";
import { storeOrigin } from "../site.js";
import "./admin.css";

const fields = { name: "Nombre del producto", masterName: "Nombre anterior", brand: "Marca", category: "Categoría", publish: "Publicación", concentration: "Concentración", description: "Descripción", olfactoryFamily: "Familia olfativa", notes: "Notas" };
const valueLabel = (value) => typeof value === "boolean" ? value ? "Publicar" : "Ocultar" : value == null || value === "" ? "Sin completar" : String(value);
const dateLabel = (value) => value && !Number.isNaN(new Date(value).valueOf()) ? new Date(value).toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short" }) : "";

function PrivacyLink() {
  return <a className="text-link" href={`${storeOrigin}/privacidad`} target="_blank" rel="noreferrer" aria-label="Política de privacidad (abre en una nueva pestaña)">Política de privacidad</a>;
}

function DraftReview({ draft, home, busy, releases, deployedCommit, user, onPublish, onPublishEditorial, onDiscard, onRetry, onRestore }) {
  const [confirm, setConfirm] = useState(null);
  const count = draft.products.length + draft.photos.length + Number(!!draft.home);
  const locked = releases.find((release) => releaseRunning(release) || releaseNeedsRecovery(release));
  const running = Boolean(locked);
  const canRetry = (release) => (!locked || locked.id === release.id) && canRetryRelease(release, draft.version);
  const latest = releases.find((release) => release.status === "complete");
  const action = async () => {
    const intent = confirm; setConfirm(null);
    if (intent.kind === "publish") await onPublish();
    if (intent.kind === "discard") await onDiscard();
    if (intent.kind === "restore") await onRestore(intent.id);
  };
  return <section className="admin-section" aria-labelledby="admin-release-title"><header className="admin-section-heading"><div><h1 id="admin-release-title">Publicaciones</h1><p>Revisá el borrador y seguí el resultado en producción.</p></div><span className="admin-state">{count ? `${count} cambios guardados` : "Sin cambios pendientes"}</span></header>
    <section className="admin-panel"><h2>Borrador</h2>{!count && <p className="admin-empty">Los cambios que guardes en Catálogo, Fotos o Portada aparecerán acá.</p>}
      {draft.products.map((change) => <article className="admin-change" key={change.id}><header><strong>{change.after.name}</strong><span>{change.id}</span></header>{!change.before && <p className="admin-success">Nuevo producto</p>}{change.reconcilePublish && <p>Aplicar en la web la publicación indicada en el maestro.</p>}<dl>{Object.entries(fields).filter(([key]) => !sameValue(change.before?.[key], change.after[key])).map(([key, label]) => <div key={key}><dt>{label}</dt><dd><span className="admin-old-value">{valueLabel(change.before?.[key])}</span><span aria-hidden="true"> → </span><strong>{valueLabel(change.after[key])}</strong></dd></div>)}</dl></article>)}
      {draft.photos.map((photo) => <article className="admin-change" key={photo.id}><header><strong>Reemplazo de foto</strong><span>{photo.id}</span></header><p>{photo.backgroundTreatment?.kind === "native" ? "Transparencia original" : "Fondo fotográfico"}{photo.crop ? ` · Encuadre de ${photo.crop.width} × ${photo.crop.height} px` : ""}</p></article>)}
      {draft.home && <article className="admin-change"><header><strong>Portada</strong></header><p>{draft.home.hero?.title ?? home.hero.title}</p><p className="admin-hint">Contenido, visibilidad y orden de secciones preparados para publicar.</p></article>}
      {!!count && <div className="admin-form-actions">{user.role === "admin" ? <button className="button" disabled={busy || running} onClick={() => setConfirm({ kind: "publish" })}>{locked && releaseNeedsRecovery(locked) ? "Publicación pendiente de recuperación" : busy || running ? "Publicación en curso…" : "Publicar todo el borrador"}</button> : <p className="admin-hint">Un administrador puede publicar este borrador.</p>}<button className="button button-outline" disabled={busy || running} onClick={() => setConfirm({ kind: "discard" })}>Descartar borrador</button></div>}
    </section>
    {user.role === "admin" && <EditorialReview busy={busy || running} version={draft.version} onPublish={onPublishEditorial} />}
    <section className="admin-release-history"><h2>Historial</h2>{!releases.length && <p className="admin-empty">Las publicaciones aparecerán acá con su resultado.</p>}{releases.map((release) => <article className="admin-panel admin-release" key={release.id}><header><strong>{releaseLabels[release.status] ?? release.status}</strong><time dateTime={release.createdAt}>{dateLabel(release.createdAt)}</time></header>
      {release.commit && <p>Versión <code>{release.commit.slice(0, 8)}</code>{release.verification && ` · ${release.verification.products} fichas y ${release.verification.verifiedFiles} archivos de imagen verificados`}</p>}
      {release.visibilityCount != null && <p>Visibilidad de {release.visibilityCount} fichas · Sheets: {sheetsReleaseStatus(release)}</p>}{release.editorialCount != null && <p>Actualización de {release.editorialCount} {release.editorialCount === 1 ? "ficha" : "fichas"} desde Sheets{release.status === "complete" ? " · verificada en la tienda" : ""}</p>}{release.actorName && <p>{release.actorName}</p>}{release.error && <p className="admin-error">{typeof release.error === "string" ? release.error : release.error.message}</p>}
      {releaseNeedsRecovery(release) && <p className="admin-hint">{release.commit ? "El cambio ya está en GitHub. Comprobá el despliegue en Vercel. Reintentar solo vuelve a verificar la tienda." : "Puede haber cambios guardados en Sheets. Recuperá esta misma publicación antes de editar el borrador."}</p>}
      {release.message && <p>{release.message}</p>}{release.archivePending?.length > 0 && <p className="admin-hint">Las fotos ya están publicadas. Falta archivar los originales de {release.archivePending.join(", ")} en Drive.</p>}
      <div className="admin-inline-actions">{release.url && <a className="text-link" href={release.url} target="_blank" rel="noreferrer">Ver publicación ↗</a>}{user.role === "admin" && canRetry(release) && <button className="button button-outline" disabled={busy} onClick={() => onRetry(release.id)}>{release.commit ? "Reintentar verificación" : "Reintentar"}</button>}{user.role === "admin" && release.id === latest?.id && release.commit && release.commit === deployedCommit && !count && <button className="text-button" disabled={busy || running} onClick={() => setConfirm({ kind: "restore", id: release.id })}>Deshacer esta publicación</button>}</div></article>)}</section>
    {confirm && <Modal className="admin-dialog admin-confirm" labelledBy="admin-confirm-title" onClose={() => setConfirm(null)}><h2 id="admin-confirm-title">{confirm.kind === "publish" ? "Publicar todo el borrador" : confirm.kind === "discard" ? "Descartar borrador" : "Deshacer publicación"}</h2><p>{confirm.kind === "publish" ? "Se aplicarán todos los cambios guardados en el borrador y se preparará una nueva versión de la web. Podés seguir el avance desde acá." : confirm.kind === "discard" ? "Se quitarán los cambios pendientes guardados en el panel." : "Se preparará una publicación que recupera los valores y fotos anteriores a este cambio. La operación quedará en el historial."}</p><div className="admin-form-actions"><button className="button" onClick={action}>Confirmar</button><button className="button button-outline" onClick={() => setConfirm(null)}>Cancelar</button></div></Modal>}
  </section>;
}

export default function AdminPage() {
  if (window.location.pathname === "/admin/preview") return <PreviewPage />;
  return <AdminWorkspace />;
}

function AdminWorkspace() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [requestBusy, setBusy] = useState(false);
  const [tab, setTab] = useState("catalog");
  const [filters, setFilters] = useState({ query: "", status: "all", category: "all" });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [isNew, setIsNew] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [chosen, setChosen] = useState(new Set());
  const [plan, setPlan] = useState(null);
  const [review, setReview] = useState(false);
  const requestLock = useRef(false);
  const latest = useRef(0);
  const initial = useCallback(async () => {
    const generation = ++latest.current;
    setLoading(true); setError("");
    try {
      const identity = await adminRequest("session");
      const authError = new URLSearchParams(location.search).get("auth_error");
      if (authError && !identity.user) setError(authError === "access_denied" ? "Esta cuenta de Vercel todavía no tiene acceso a la administración de Aleatur." : "No pudimos validar el ingreso con Vercel. Intentá nuevamente.");
      if (generation !== latest.current) return;
      setSession(identity);
      if (identity.user) {
        const next = await adminRequest("bootstrap");
        if (generation !== latest.current) return;
        setData({ ...next, draft: { ...emptyDraft(), ...next.draft }, releases: next.releases ?? [] });
      } else setData(null);
    } catch (failure) { if (generation === latest.current) setError(failure.message); } finally { if (generation === latest.current) setLoading(false); }
  }, []);
  useEffect(() => {
    document.title = "Administración | Aleatur";
    let robots = document.head.querySelector('meta[name="robots"]');
    if (!robots) { robots = document.createElement("meta"); robots.name = "robots"; document.head.append(robots); }
    robots.content = "noindex, nofollow";
    initial();
    return () => { latest.current++; };
  }, [initial]);
  const refresh = useCallback(async () => {
    const generation = ++latest.current;
    const next = await adminRequest("bootstrap");
    if (generation !== latest.current) return;
    setData({ ...next, draft: { ...emptyDraft(), ...next.draft }, releases: next.releases ?? [] });
  }, []);
  const activeBatch = plan?.release && (data?.releases?.find((release) => release.id === plan.release.id) ?? plan.release);
  const publishing = data?.releases?.some(releaseRunning) || (activeBatch && releaseRunning(activeBatch));
  const recovery = data?.releases?.find(releaseNeedsRecovery);
  const busy = requestBusy || Boolean(publishing || recovery);
  const refreshingBatch = plan?.release && !data?.releases?.some((release) => release.id === plan.release.id);
  useEffect(() => {
    if (!unsaved && !editing) return;
    const preventExit = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", preventExit);
    return () => window.removeEventListener("beforeunload", preventExit);
  }, [unsaved, editing]);
  useEffect(() => {
    if (!publishing && !refreshingBatch) return;
    // Poll the private history only. Reload Sheets once the worker has stopped.
    const controller = new AbortController();
    let pending = false;
    const timer = setInterval(async () => {
      if (pending) return;
      pending = true;
      const generation = latest.current;
      try {
        const { releases } = await adminRequest("history", { signal: controller.signal });
        if (generation !== latest.current || controller.signal.aborted) return;
        if (releases.some(releaseRunning)) setData((current) => current && { ...current, releases });
        else await refresh();
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      } finally { pending = false; }
    }, 8000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [publishing, refreshingBatch, refresh]);
  const mutate = async (action, body, message) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await adminRequest(action, { body, csrf: session.csrf });
      if (action === "draft" && response.draft) setData((current) => ({ ...current, draft: { ...emptyDraft(), ...response.draft } }));
      else if (response.release && releaseRunning(response.release)) {
        // The queue response already identifies the job. Start following it even
        // if the next Sheets read is slow or temporarily unavailable.
        latest.current++;
        setData((current) => current && {
          ...current,
          releases: [response.release, ...current.releases.filter((entry) => entry.id !== response.release.id)],
        });
      } else await refresh();
      if (message) setNotice(message);
      return response;
    } catch (failure) {
      if (failure.status === 401) { setSession({ user: null }); setData(null); }
      setError(failure.message);
      throw failure;
    } finally { setBusy(false); }
  };
  const saveDraft = (draft, message = "Cambio guardado en el borrador.") => mutate("draft", draft, message);
  const guardedMutation = (action, body, message) => mutate(action, body, message).catch(() => {});
  const logout = async () => {
    setBusy(true); setError("");
    try { await adminRequest("logout", { body: {}, csrf: session.csrf }); setSession({ user: null }); setData(null); setPlan(null); setReview(false); setChosen(new Set()); } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };

  if (!session?.user || !data) {
    const denied = new URLSearchParams(location.search).get("auth_error") === "access_denied";
    const reference = new URLSearchParams(location.hash.slice(1)).get("sub");
    const safeReference = denied && /^[A-Za-z0-9:_-]{3,200}$/.test(reference ?? "") ? reference : null;
    return <div className="admin-app admin-login">
      <a className="admin-brand" href={storeOrigin}>Aleatur</a>
      <main className="admin-login-card">
        <p className="eyebrow">Administración</p>
        <h1>{session?.user ? "Sesión iniciada." : "Tu catálogo, al día."}</h1>
        <p>{session?.user ? `Ingresaste como ${session.user.name || "cuenta de Vercel"}. Estamos conectando el catálogo.` : "Ingresá con la cuenta de Vercel habilitada para Aleatur."}</p>
        {loading ? <p role="status">{session?.user ? "Cargando el catálogo…" : "Verificando acceso…"}</p> : session?.user
          ? <div className="admin-inline-actions"><button className="button" onClick={initial}>Reintentar conexión</button><button className="button button-outline" onClick={logout} disabled={requestBusy}>Salir</button></div>
          : <a className="button" href="/api/admin?action=login">Entrar con Vercel <span aria-hidden="true">↗</span></a>}
        {error && <div className="admin-error" role="alert"><p>{error}</p>{!session?.user && <button className="text-button" onClick={initial}>Reintentar conexión</button>}</div>}
        {safeReference && <p className="admin-hint">Para solicitar acceso, compartí este identificador con la persona administradora de Aleatur. <code className="admin-access-reference">{safeReference}</code></p>}
        <div className="admin-inline-actions"><a className="text-link" href={storeOrigin}>Volver a la tienda</a><PrivacyLink /></div>
      </main>
    </div>;
  }
  const draft = data.draft;
  const products = effectiveProducts(data.products, draft);
  let projectedProducts = [], projectionError = "";
  try { projectedProducts = applyProductChanges(data.liveProducts, draft.products); } catch (failure) { projectionError = failure.message; }
  const live = new Map(data.liveProducts.map((product) => [product.id, product]));
  const visible = filterProducts(products, filters, data.liveProducts, draft, data.products);
  const totalPages = Math.max(1, Math.ceil(visible.length / 24));
  const currentPage = Math.min(page, totalPages);
  const result = visible.slice((currentPage - 1) * 24, currentPage * 24);
  const canSelect = session.user.role === "admin";
  const candidates = visibilityCandidates(data.products, data.liveProducts, draft);
  const masterById = new Map(data.products.map((row) => [row.id, row]));
  const matching = visible.filter(({ id }) => candidates.has(id));
  const selection = [...chosen].map((id) => candidates.get(id)).filter(Boolean);
  const pick = (ids, value) => setChosen((current) => {
    const next = new Set(current);
    for (const id of ids) value ? next.add(id) : next.delete(id);
    return next;
  });
  const beginVisibility = (items) => {
    setPlan({ version: draft.version, batches: visibilityBatches(items), index: 0, release: null });
    setReview(true);
  };
  const batchComplete = activeBatch?.status === "complete";
  const reviewedBatch = plan?.batches[plan.index + Number(batchComplete)];
  const expectedVersion = batchComplete ? activeBatch.version + 1 : plan?.version;
  const planStale = reviewedBatch && (!activeBatch || batchComplete) && (draft.version > expectedVersion ||
    (draft.version === expectedVersion && reviewedBatch.some((item) => !sameValue(item, candidates.get(item.id)))));
  const sendVisibility = async (index) => {
    if (requestLock.current || busy || publishing || planStale || draft.version !== expectedVersion) return;
    requestLock.current = true;
    try {
      const { release } = await mutate("publish-visibility", { version: expectedVersion, items: reviewedBatch });
      setPlan({ ...plan, index, release });
      pick(reviewedBatch.map(({ id }) => id), false);
    } catch (failure) {
      if (failure.status === 409) setReview(false);
    } finally { requestLock.current = false; }
  };
  const pendingCount = draft.products.length + draft.photos.length + Number(!!draft.home);
  const selectTab = (next) => {
    if (next === tab) return;
    if (unsaved && !window.confirm("Hay cambios sin guardar. ¿Cambiar de sección y descartarlos?")) return;
    setUnsaved(false); setTab(next); setNotice(""); setError("");
  };
  const newProduct = () => {
    setIsNew(true);
    setEditing({ id: nextProductId(products), brand: "", name: "", category: "PERFUMES", publish: false, image: "" });
  };
  return <div className="admin-app"><a className="skip-link" href="#admin-content">Saltar al contenido</a><header className="admin-header"><div className="admin-identity"><a className="admin-brand" href="/admin">Aleatur</a><span>Administración</span></div><div className="admin-account"><span>{session.user.name || "Cuenta de Vercel"}</span><a className="text-link" href={storeOrigin} target="_blank" rel="noreferrer">Ver tienda ↗</a><button className="text-button" onClick={logout} disabled={requestBusy}>Salir</button></div></header>
    <div className="admin-layout"><nav className="admin-nav" aria-label="Administración">{[["catalog", "Catálogo"], ["home", "Portada"], ["photos", "Fotos"], ["releases", "Publicaciones"]].map(([key, label]) => <button type="button" aria-current={tab === key ? "page" : undefined} key={key} onClick={() => selectTab(key)}>{label}{key === "releases" && pendingCount > 0 && <span className="admin-nav-count">{pendingCount}</span>}</button>)}<p className="admin-nav-role">{session.user.role === "admin" ? "Administrador" : "Editor"}</p></nav>
      <main id="admin-content" className="admin-content" tabIndex={-1}>{error && <div className="admin-banner admin-error" role="alert"><p>{error}</p><button className="text-button" onClick={() => { refresh().then(() => setError("")).catch((failure) => setError(failure.message)); }}>Actualizar datos</button></div>}{notice && <p className="admin-banner admin-success" role="status">{notice}</p>}
        {recovery && <div className="admin-banner admin-error" role="alert"><p>Hay una publicación pendiente de recuperación. El borrador queda protegido hasta resolverla.</p>{tab !== "releases" && <button className="text-button" onClick={() => selectTab("releases")}>Ver publicaciones</button>}</div>}
        {tab === "catalog" && <section className="admin-section" aria-labelledby="admin-catalog-title"><header className="admin-section-heading"><div><h1 id="admin-catalog-title">Catálogo</h1><p>{products.length} productos en el maestro · {data.liveProducts.length} en línea</p></div><button className="button" onClick={newProduct} disabled={busy}>Nuevo producto</button></header><div className="admin-catalog-filters"><label>Buscar<input type="search" placeholder="Código, perfume o marca" value={filters.query} onChange={(event) => { setFilters((current) => ({ ...current, query: event.target.value })); setPage(1); }} /></label><label>Estado<select value={filters.status} onChange={(event) => { setFilters((current) => ({ ...current, status: event.target.value })); setPage(1); }}>{[["all", "Todos"], ["publish", "Marcados para publicar"], ["hidden", "Marcados para ocultar"], ["missing-photo", "Pendientes de foto"], ["differences", "Diferencias con la web"], ["draft", "Con cambios en borrador"]].map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label><label>Categoría<select value={filters.category} onChange={(event) => { setFilters((current) => ({ ...current, category: event.target.value })); setPage(1); }}><option value="all">Todas</option>{categoryOptions.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label></div>
          {canSelect && <div className="admin-panel admin-visibility-controls" aria-label="Publicación selectiva">
            <p>Seleccioná fichas para aplicar solo la visibilidad indicada en el maestro o guardada en el borrador.</p>
            <div className="admin-inline-actions"><button className="text-button" disabled={!!plan || busy || publishing || !matching.length} onClick={() => pick(matching.map(({ id }) => id), true)}>Seleccionar elegibles del filtro ({matching.length})</button>
              <button className="text-button" disabled={!!plan || !chosen.size} onClick={() => setChosen(new Set())}>Quitar selección</button>
              {plan ? <><button className="button" onClick={() => setReview(true)}>Ver tandas de visibilidad</button>
                <button className="text-button" disabled={busy || (activeBatch && releaseRunning(activeBatch))} onClick={() => setPlan(null)}>{batchComplete && !reviewedBatch ? "Cerrar seguimiento" : "Descartar tandas pendientes"}</button></>
                : <button className="button" disabled={busy || publishing || !selection.length} onClick={() => beginVisibility(selection)}>Revisar visibilidad ({selection.length})</button>}
            </div>
          </div>}
          <div className="admin-product-list"><div className="admin-product-list-head"><span>Producto</span><span>Estado del maestro</span><span>Web actual</span><span /></div>{result.map((product) => <article className="admin-product-row" key={product.id}><div className="admin-product-name">{canSelect && candidates.has(product.id) && <input type="checkbox" className="admin-visibility-checkbox" aria-label={`Seleccionar ${product.name} (${product.id})`} checked={chosen.has(product.id)} disabled={!!plan || busy || publishing} onChange={(event) => pick([product.id], event.target.checked)} />}{live.has(product.id) ? <img src={`/products/${product.id}.webp`} alt="" width={48} height={60} loading="lazy" /> : <span className="admin-thumb-empty" aria-hidden="true">—</span>}<div><span className="admin-product-code">{product.id} · {product.brand}</span><strong>{product.name}</strong>{draft.products.some((change) => change.id === product.id) && <small>En borrador</small>}</div></div><span className={masterById.get(product.id)?.publish ? "admin-state" : "admin-muted"}>{masterById.has(product.id) ? masterById.get(product.id).publish ? "Publicar" : "Ocultar" : "Sin alta"}{masterById.has(product.id) && masterById.get(product.id).publish !== product.publish && <small className="admin-draft-visibility">Borrador: {product.publish ? "Publicar" : "Ocultar"}</small>}</span><div className="admin-live-state"><span className={live.has(product.id) ? "admin-state" : "admin-muted"}>{live.has(product.id) ? "En línea" : "Sin publicar"}</span>{(live.has(product.id) !== product.publish || candidates.has(product.id)) && <span className="admin-difference">Diferencia</span>}</div><div className="admin-row-actions"><button className="text-button" onClick={() => { setIsNew(false); setEditing(product); }} disabled={busy}>Editar</button>{!canSelect && live.has(product.id) !== product.publish && <button className="text-button admin-reconcile" disabled={busy || !!draft.products.find((change) => change.id === product.id)?.reconcilePublish} onClick={() => saveDraft(updateProduct(draft, data.products, product, { reconcilePublish: true }), `El estado de ${product.id} quedó preparado para aplicar a la web.`).catch(() => {})}>Aplicar estado del maestro</button>}</div></article>)}{!result.length && <p className="admin-empty">No hay productos para esta búsqueda.</p>}</div>
          <nav className="admin-pagination" aria-label="Páginas del catálogo"><p>{visible.length ? `${(currentPage - 1) * 24 + 1}–${Math.min(currentPage * 24, visible.length)} de ${visible.length}` : "0 productos"}</p><button className="text-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</button><span>{currentPage} / {totalPages}</span><button className="text-button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}>Siguiente</button></nav>
        </section>}
        {tab === "home" && <HomeEditor key={draft.version} config={draft.home ?? data.home} products={projectedProducts} liveProducts={data.liveProducts} projectionError={projectionError} photos={draft.photos} onDirty={setUnsaved} busy={busy} onSave={async (home) => { await saveDraft({ ...draft, home: sameValue(home, data.home) ? null : home }, "Portada guardada en el borrador."); }} />}
        {tab === "photos" && <PhotoEditor products={products} photos={draft.photos} liveProducts={data.liveProducts} csrf={session.csrf} busy={busy} onRemove={(id) => {
          const product = products.find((item) => item.id === id);
          const original = data.products.find((item) => item.id === id);
          const next = live.has(id) ? draft : updateProduct(draft, data.products, { ...product, image: original?.image ?? "" });
          return saveDraft({ ...next, photos: next.photos.filter((item) => item.id !== id) }, "Foto retirada del borrador.");
        }} onSave={(photo) => {
          const product = products.find((item) => item.id === photo.id);
          const next = updateProduct(draft, data.products, { ...product, image: photo.id });
          return saveDraft({ ...next, photos: [...next.photos.filter((item) => item.id !== photo.id), photo] }, "Foto guardada en el borrador.");
        }} />}
        {tab === "releases" && <DraftReview draft={draft} home={data.home} busy={requestBusy} deployedCommit={data.deployedCommit} releases={data.releases} user={session.user} onPublish={() => guardedMutation("publish", { version: draft.version }, "Publicación iniciada. El estado se actualizará acá.")} onPublishEditorial={(body) => mutate("publish-editorial", body)} onDiscard={() => saveDraft(emptyDraft(draft.version), "Borrador descartado.").catch(() => {})} onRetry={(id) => guardedMutation("retry", { id }, "Reintento iniciado.")} onRestore={(id) => guardedMutation("restore", { id }, "Restauración preparada.")} />}
        <footer className="admin-privacy"><PrivacyLink /></footer>
      </main></div>
    {review && plan && <VisibilityReview plan={plan} version={draft.version} release={activeBatch} refreshed={draft.version === expectedVersion && !publishing && !recovery} busy={requestBusy} blocked={planStale} error={error} onRefresh={() => refresh().then(() => setError("")).catch((failure) => setError(failure.message))} onClose={() => { setReview(false); if (!plan.release || (batchComplete && !reviewedBatch)) setPlan(null); }} onSend={sendVisibility} onRetry={(id) => guardedMutation("retry", { id })} onHistory={() => { setReview(false); selectTab("releases"); }} />}
    {editing && <ProductEditor product={editing} isNew={isNew} live={live.has(editing.id)} busy={busy} onClose={() => setEditing(null)} onSave={async (product) => { if (isNew && products.some((item) => item.id === product.id)) throw new Error("Ese código ya existe. Elegí otro código disponible."); await saveDraft(updateProduct(draft, data.products, product)); setEditing(null); }} />}
  </div>;
}
