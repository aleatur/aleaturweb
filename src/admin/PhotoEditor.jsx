import { useEffect, useMemo, useRef, useState } from "react";
import { adminRequest } from "./api.js";
import { photoUrl } from "./model.js";
import { ProductCard } from "../components/ProductCard.jsx";
import { ProductImage } from "../components/ProductImage.jsx";
import { fullPhotoCrop, inspectPhotoCrop, maySavePhoto, photoFrameSize, supportsNativeBackground, validPhotoCrop } from "./photo-preview.js";

function PhotoCanvas({ image, crop, flatten = false, label }) {
  const canvas = useRef(null);
  useEffect(() => {
    const target = canvas.current;
    if (!validPhotoCrop(image, crop)) {
      target.width = target.height = 1;
      return;
    }
    const { width, height } = photoFrameSize(crop, 800);
    target.width = width;
    target.height = height;
    const context = target.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, width, height);
    if (flatten) {
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(image, crop.left, crop.top, crop.width, crop.height, 0, 0, target.width, target.height);
  }, [image, crop, flatten]);
  return <canvas ref={canvas} role="img" aria-label={label} />;
}

function CropPreview({ image, crop, background }) {
  return <div className="admin-photo-surface" style={{ background }}><PhotoCanvas image={image} crop={crop} label="Vista previa del encuadre" /></div>;
}

function CatalogPhotoPreview({ product, published, proposed, loading, showingProposal, onToggle, canCompare }) {
  if (!product) return null;
  const title = showingProposal ? "Vista previa" : "Foto publicada";
  const cardProduct = showingProposal ? product : published ?? product;
  const cardImage = showingProposal
    ? proposed || <span className="admin-photo-card-empty" data-alpha>{loading ? "Abriendo original…" : "Elegí una foto y un encuadre válido."}</span>
    : published
      ? <ProductImage product={{ ...published, webp: `/products/${published.id}.webp` }} />
      : <span className="admin-photo-card-empty" data-alpha>Este producto aún no está en línea.</span>;
  return <section className="admin-catalog-photo-preview" aria-labelledby="admin-photo-card-title">
    <div className="admin-photo-preview-heading">
      <h2 id="admin-photo-card-title">{title}</h2>
      {canCompare && <button type="button" className="text-button" onClick={onToggle}>{showingProposal ? "Ver foto publicada" : "Volver a la vista previa"}</button>}
    </div>
    <div className="admin-photo-comparison catalog-grid product-grid">
      <ProductCard product={cardProduct} preview={{ image: cardImage }} />
    </div>
  </section>;
}

const transparencyMessage = {
  opaque: "Este encuadre no tiene transparencia. Si la foto tiene fondo blanco, vas a ver un recuadro blanco en la tienda. Para evitarlo, elegí un PNG o WebP con transparencia real.",
  limited: "Hay muy poca transparencia en este encuadre o no llega al borde. Revisá la tarjeta: el fondo puede seguir viéndose como un recuadro.",
  empty: "No se ve el producto en este encuadre. Revisá el archivo o ampliá el recorte.",
  unknown: "No pudimos comprobar la transparencia del encuadre. Volvé a elegir el archivo antes de usar la opción de transparencia.",
};

export function PhotoEditor({ products, photos, liveProducts, csrf, busy, onSave, onRemove }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [fileId, setFileId] = useState("");
  const [showPublished, setShowPublished] = useState(false);
  const [loadedPhoto, setLoadedPhoto] = useState(null);
  const image = loadedPhoto?.fileId === fileId ? loadedPhoto.image : null;
  const [crop, setCrop] = useState(null);
  const [kind, setKind] = useState("photograph");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [backgroundConfirmed, setBackgroundConfirmed] = useState(false);
  const resetReview = () => { setConfirmed(false); setBackgroundConfirmed(false); };
  const [uploading, setUploading] = useState(false);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [filter, setFilter] = useState("");
  const zoom = useRef(null);
  const uploadInput = useRef(null);
  const product = products.find((item) => item.id === productId);
  const selectedFile = files.find((file) => file.id === fileId);
  const published = liveProducts.find((item) => item.id === productId);
  const staged = photos.find((photo) => photo.id === productId);
  const load = async () => {
    setLoading(true); setError("");
    try {
      const data = await adminRequest("photos");
      setFiles(data.files.map((file) => ({ ...file, id: file.id ?? file.fileId, name: file.name ?? file.title })));
    } catch (failure) { setError(failure.message); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!fileId) return;
    let cancelled = false;
    const source = new Image();
    setLoadedPhoto(null); setCrop(null); setConfirmed(false); setBackgroundConfirmed(false); setReason(""); setSourceLoading(true); setError("");
    source.onload = () => {
      if (cancelled) return;
      const full = fullPhotoCrop(source);
      setLoadedPhoto({ fileId, image: source });
      setCrop(full);
      setKind(supportsNativeBackground(inspectPhotoCrop(source, full)) ? "native" : "photograph");
      setSourceLoading(false);
    };
    source.onerror = () => { if (!cancelled) { setSourceLoading(false); setError("No pudimos abrir el original. Volvé a elegirlo o recargá la biblioteca."); } };
    source.src = photoUrl(fileId);
    return () => { cancelled = true; };
  }, [fileId]);
  const upload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(""); setMessage("");
    if (!product) { setError("Elegí el producto de la foto."); return; }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) { setError("Elegí una imagen PNG, JPG o WebP."); return; }
    if (file.size < 1 || file.size > 20 * 1024 * 1024) { setError("Elegí una foto de hasta 20 MB."); return; }
    setUploading(true);
    try {
      const data = await adminRequest("upload", { body: { id: productId, name: file.name, mimeType: file.type, bytes: file.size }, csrf });
      const response = await fetch(data.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!response.ok) throw new Error("La carga quedó incompleta. Volvé a intentar con el archivo original.");
      const uploaded = await response.json();
      const newId = uploaded.id ?? uploaded.fileId ?? data.fileId;
      if (!newId) throw new Error("Drive recibió el archivo, pero falta su identificador. Recargá la biblioteca para seleccionarlo.");
      await load();
      setFileId(newId);
      setShowPublished(false);
      setMessage("Original cargado. Revisá el encuadre antes de guardarlo.");
    } catch (failure) { setError(failure.message); } finally { setUploading(false); event.target.value = ""; }
  };
  const cropValid = validPhotoCrop(image, crop);
  const alpha = useMemo(() => inspectPhotoCrop(image, crop), [image, crop]);
  const eligible = cropValid && maySavePhoto({ alpha, kind, reason, confirmed, backgroundConfirmed });
  const save = async () => {
    setError(""); setMessage("");
    if (!eligible) { setError("Revisá el encuadre, el tipo de fondo y las confirmaciones antes de guardar."); return; }
    try {
      await onSave({ id: productId, fileId, crop, backgroundTreatment: { kind, ...(kind === "photograph" ? { reason: reason.trim() } : {}) } });
      setMessage(`La foto de ${product.name} quedó en el borrador.`);
    } catch (failure) { setError(failure.message); }
  };
  const available = files.filter((file) => file.name.toLocaleLowerCase("es").includes(filter.toLocaleLowerCase("es")));
  return (
    <section className="admin-section" aria-labelledby="admin-photos-title">
      <header className="admin-section-heading"><div><h1 id="admin-photos-title">Fotos</h1><p>Revisá el original y su encuadre antes de publicar.</p></div><button className="button button-outline" onClick={load} disabled={loading || uploading}>{loading ? "Cargando…" : "Actualizar biblioteca"}</button></header>
      <div className="admin-photo-layout">
        <div className="admin-photo-library">
          <label>Producto<select value={productId} onChange={(event) => { setProductId(event.target.value); setFileId(""); setShowPublished(false); setSourceLoading(false); setMessage(""); setError(""); resetReview(); setReason(""); }}>{products.map((item) => <option key={item.id} value={item.id}>{item.id} · {item.brand} · {item.name}</option>)}</select></label>
          <button type="button" className="button" onClick={() => uploadInput.current.click()} disabled={uploading || busy || !productId}>{uploading ? "Cargando original…" : "Subir una foto"}</button>
          <input ref={uploadInput} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} tabIndex={-1} />
          <label>Buscar en Drive<input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Código o nombre del archivo" /></label>
          <div className="admin-file-list" aria-label="Originales de Drive" aria-busy={loading}>
            {available.map((file) => <button type="button" className={file.id === fileId ? "admin-file active" : "admin-file"} key={file.id} onClick={() => { setFileId(file.id); setShowPublished(false); setMessage(""); if (fileId !== file.id) resetReview(); }} aria-pressed={file.id === fileId}><span>{file.name}</span>{file.folderName && <small>{file.folderName}</small>}</button>)}
            {!loading && !available.length && <p className="admin-empty">No hay archivos para esa búsqueda.</p>}
          </div>
        </div>
        <div className="admin-photo-workspace">
          <CatalogPhotoPreview product={product} published={published} loading={sourceLoading}
            showingProposal={Boolean(fileId) && !showPublished} canCompare={Boolean(fileId && published)}
            onToggle={() => setShowPublished((current) => !current)} proposed={cropValid && (
            <div className="gallery-picture gallery-catalog admin-proposed-gallery" data-alpha={kind === "native" && supportsNativeBackground(alpha) || undefined}
              style={{ backgroundColor: kind === "photograph" ? "#fff" : "transparent" }}>
              <PhotoCanvas image={image} crop={crop} flatten={kind === "photograph"} label={`Foto propuesta de ${product?.name} en la tarjeta del catálogo`} />
            </div>
          )} />

          {image && <>
            <div className="admin-section-heading admin-compact-heading"><div><h2>Encuadre</h2><p>{image.naturalWidth} × {image.naturalHeight} px · {selectedFile?.name}</p></div><button className="text-button" onClick={() => { setCrop(fullPhotoCrop(image)); resetReview(); }}>Usar imagen completa</button></div>
            <div className="admin-crop-fields">{[["left", "Desde la izquierda"], ["top", "Desde arriba"], ["width", "Ancho"], ["height", "Alto"]].map(([key, label]) => <label key={key}>{label}<input type="number" min={key === "width" || key === "height" ? 1 : 0} step={1} value={crop?.[key] ?? ""} onChange={(event) => { setCrop((current) => ({ ...current, [key]: Number(event.target.value) })); resetReview(); }} /></label>)}</div>
            {!cropValid && <p className="admin-error" role="alert">El encuadre excede el original.</p>}
            {transparencyMessage[alpha] && <p className="admin-photo-warning" role="status">{transparencyMessage[alpha]}</p>}
            {alpha === "transparent" && kind === "photograph" && <p className="admin-photo-warning" role="status">Con esta opción se rellenarán de blanco las zonas transparentes. Si querés que se vea el fondo oscuro de la tarjeta, elegí Transparencia del original.</p>}
            <label>Fondo<select value={kind} onChange={(event) => { setKind(event.target.value); resetReview(); }}><option value="native" disabled={!supportsNativeBackground(alpha)}>Transparencia del original</option><option value="photograph">Conservar fondo de la fotografía</option></select></label>
            {kind === "photograph" && <label>Motivo para conservar el fondo<textarea rows={2} maxLength={600} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Por ejemplo, conservar reflejos, etiquetas claras o un conjunto completo." required /></label>}
            {kind === "photograph" && <label className="admin-check"><input type="checkbox" checked={backgroundConfirmed} onChange={(event) => setBackgroundConfirmed(event.target.checked)} />Revisé la tarjeta y quiero conservar el fondo como excepción.</label>}
            {cropValid && <div className="admin-photo-surfaces">{["#1c1b1f", "#808080", "#ffffff"].map((background) => <CropPreview key={background} image={image} crop={crop} background={background} />)}</div>}
            <button type="button" className="text-button" onClick={() => zoom.current.showModal()} disabled={!cropValid}>Ampliar vista previa</button>
            <label className="admin-check"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />Confirmo que el código corresponde al perfume y se ven completos el frasco, la tapa, las etiquetas y las piezas del conjunto.</label>
            <button type="button" className="button" disabled={!eligible || busy || uploading} onClick={save}>{busy ? "Guardando…" : "Guardar foto en borrador"}</button>
            <dialog className="admin-photo-zoom" ref={zoom}><button className="text-button" onClick={() => zoom.current.close()}>Cerrar imagen</button><CropPreview image={image} crop={cropValid ? crop : null} background="#1c1b1f" /></dialog>
          </>}
          {staged && <div><p className="admin-hint">Este producto tiene una foto guardada en el borrador.</p><button className="text-button" disabled={busy} onClick={() => onRemove(productId).then(() => setMessage("Foto retirada del borrador.")).catch((failure) => setError(failure.message))}>Quitar foto del borrador</button></div>}
          {error && <p className="admin-error" role="alert">{error}</p>}
          {message && <p className="admin-success" role="status">{message}</p>}
        </div>
      </div>
    </section>
  );
}
