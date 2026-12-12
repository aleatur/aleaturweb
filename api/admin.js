import { createHash, timingSafeEqual } from "node:crypto";
import catalog from "../src/data/catalog.generated.json" with { type: "json" };
import home from "../src/data/home.generated.json" with { type: "json" };
import gallery from "../src/data/product-gallery.json" with { type: "json" };
import imageWidths from "../src/data/product-image-widths.json" with { type: "json" };
import { handleAuth, requireActor, assertAdminHost, assertMutation } from "../server/admin/auth.mjs";
import { listAccess, setAccess } from "../server/admin/store.mjs";
import { visibilityRequest } from "../server/admin/visibility.mjs";
import { prepareDraft, problem } from "../server/admin/drafts.mjs";
import { state, saveDraft, queueRelease, dispatchFailure, jobPayload, jobUpdate } from "../server/admin/publications.mjs";
import { readMaster, readEditorial, listPhotos, readPhoto, startUpload, getPhotoMetadata } from "../server/admin/google.mjs";
import { dispatchRelease } from "../server/admin/github.mjs";
import { readApprovedPreviewImage } from "../server/admin/preview.mjs";
import { editorialPlan, editorialToken, selectEditorialPlan } from "../server/admin/editorial.mjs";
import { applyProductChanges } from "../src/data/admin-content.js";

const maxBodyBytes = 2 * 1024 * 1024;
const readActions = new Set(["bootstrap", "photos", "photo", "preview-photo", "access", "history", "editorial-preview"]);
const editActions = new Set(["draft", "upload", "publish", "publish-visibility", "publish-editorial", "retry", "restore", "access"]);
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const json = (res, body, status = 200) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
};

async function readJson(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) throw problem(415, "Se requiere contenido JSON.");
  let value = req.body;
  if (value === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += Buffer.byteLength(chunk);
      if (size > maxBodyBytes) throw problem(413, "El borrador supera el tamaño admitido.");
      chunks.push(Buffer.from(chunk));
    }
    value = Buffer.concat(chunks).toString("utf8");
  }
  if (Buffer.isBuffer(value)) value = value.toString("utf8");
  if (typeof value === "string") {
    if (Buffer.byteLength(value) > maxBodyBytes) throw problem(413, "El borrador supera el tamaño admitido.");
    try { value = JSON.parse(value); } catch { throw problem(400, "El contenido JSON no es válido."); }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw problem(400, "El formulario no es válido.");
  if (Buffer.byteLength(JSON.stringify(value)) > maxBodyBytes) throw problem(413, "El borrador supera el tamaño admitido.");
  return value;
}

function requireAdmin(actor) {
  if (actor.role !== "admin") throw problem(403, "Esta acción requiere permiso de administrador.");
}

function validRelease(id) {
  if (!uuidPattern.test(id || "")) throw problem(400, "Identificador de publicación inválido.");
  return id;
}

function verifyWorker(req) {
  const expected = process.env.ALEATUR_JOB_SECRET;
  const auth = req.headers.authorization || "";
  if (!expected || expected.length < 32 || !auth.startsWith("Bearer ")) throw problem(403, "Acceso denegado.");
  const hash = (s) => createHash("sha256").update(s).digest();
  if (!timingSafeEqual(hash(expected), hash(auth.slice(7)))) throw problem(403, "Acceso denegado.");
}

function assertProductionTarget() {
  if (process.env.VERCEL_ENV === "preview" || (process.env.VERCEL_ENV !== "production" && process.env.ADMIN_ENABLE_LOCAL_PUBLISH !== "true")) {
    throw problem(403, "La publicación en main está habilitada solamente desde el panel de producción.");
  }
}

async function freezePhotos(draft) {
  // The worker checks the edited fields again immediately before the Sheets batch.
  const master = await readMaster();
  try {
    prepareDraft(draft, master, home);
    const next = new Set(applyProductChanges(catalog, draft.products).map((product) => product.id));
    for (const photo of draft.photos) {
      if (!next.has(photo.id)) throw problem(400, `Activá ${photo.id} para publicar su foto.`);
    }
  } catch (error) {
    if (error.status) throw error;
    throw problem(409, error.message);
  }
  const photos = [];
  for (let offset = 0; offset < draft.photos.length; offset += 5) {
    const batch = draft.photos.slice(offset, offset + 5);
    const verified = await Promise.all(batch.map(async (photo) => {
      const metadata = await getPhotoMetadata(photo.fileId);
      if (!/^[a-f0-9]{64}$/.test(metadata.sha256Checksum || "")) {
        throw problem(409, `Drive todavía está verificando la foto de ${photo.id}. Reintentá en unos momentos.`);
      }
      return { ...photo, expectedSha256: metadata.sha256Checksum };
    }));
    photos.push(...verified);
  }
  return photos;
}

export default async function admin(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  try {
    const url = new URL(req.url, "http://localhost");
    const action = url.pathname === "/api/admin/callback" ? "callback" : url.searchParams.get("action") || "session";
    if (process.env.VERCEL_ENV === "preview") throw problem(403, "El panel está disponible en el dominio de producción.");
    assertAdminHost(req);
    if (await handleAuth(action, req, res)) return;
    if (action === "job") {
      assertProductionTarget();
      verifyWorker(req);
      const id = validRelease(url.searchParams.get("id"));
      if (req.method === "GET") return json(res, await jobPayload(id));
      if (req.method === "POST") return json(res, { release: await jobUpdate(id, await readJson(req)) });
      throw problem(405, "Método no permitido.");
    }
    const actor = await requireActor(req);
    if (req.method === "GET" && readActions.has(action)) {
      if (action === "bootstrap") {
        const [products, current] = await Promise.all([readMaster(), state()]);
        const deployedCommit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.ADMIN_BASE_COMMIT;
        return json(res, { products, liveProducts: catalog.filter((p) => p.publish), home, deployedCommit, ...current });
      }
      if (action === "editorial-preview") {
        requireAdmin(actor);
        const plan = editorialPlan(catalog, await readEditorial());
        return json(res, { ...plan, changes: plan.changes.map((change) => ({ ...change, token: editorialToken([change]) })) });
      }
      if (action === "history") return json(res, { releases: (await state()).releases });
      if (action === "access") { requireAdmin(actor); return json(res, { users: await listAccess() }); }
      if (action === "photos") return json(res, { files: await listPhotos() });
      if (action === "preview-photo") {
        const { draft } = await state();
        const bytes = await readApprovedPreviewImage({ id: url.searchParams.get("id"), draft, liveProducts: catalog, gallery, imageWidths,
          revision: process.env.VERCEL_GIT_COMMIT_SHA || process.env.ADMIN_BASE_COMMIT });
        res.setHeader("Content-Type", "image/webp");
        res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
        return res.end(bytes);
      }
      const fileId = url.searchParams.get("fileId");
      if (!/^[A-Za-z0-9_-]{8,180}$/.test(fileId || "")) throw problem(400, "Archivo inválido.");
      const { bytes, metadata } = await readPhoto(fileId);
      if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(metadata.mimeType)) throw problem(415, "Formato de foto inválido.");
      res.setHeader("Content-Type", metadata.mimeType);
      res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
      // Streaming avoids the buffered response limit on high-resolution originals.
      const { Readable } = await import("node:stream");
      const { pipeline } = await import("node:stream/promises");
      return await pipeline(Readable.from([bytes]), res);
    }
    if (req.method !== "POST" || !editActions.has(action)) throw problem(405, "Método no permitido.");
    assertMutation(req, actor);
    const data = await readJson(req);
    if (action === "access") {
      requireAdmin(actor);
      return json(res, { users: await setAccess(data.sub, data.role, data.name || "") });
    }
    if (action === "upload") return json(res, await startUpload(data));
    if (action === "draft") {
      const master = await readMaster();
      let prepared;
      try { prepared = prepareDraft(data, master, home); }
      catch (error) { if (error.status) throw error; throw problem(400, error.message); }
      return json(res, { draft: await saveDraft(data.version, prepared, actor) });
    }
    requireAdmin(actor);
    assertProductionTarget();
    const publishing = action === "publish" || action === "publish-visibility" || action === "publish-editorial";
    if (!publishing) validRelease(data.id);
    if (publishing && (!Number.isSafeInteger(data.version) || data.version < 0)) throw problem(400, "Versión inválida.");
    const visibility = action === "publish-visibility" ? visibilityRequest(data.items) : undefined;
    const master = visibility ? await readMaster() : undefined;
    let editorial;
    if (action === "publish-editorial") {
      if (data.items !== undefined) {
        editorial = selectEditorialPlan(catalog, await readEditorial(), data.items).changes;
      } else {
        if (typeof data.token !== "string" || !/^[a-f0-9]{64}$/.test(data.token)) throw problem(400, "Revisá los cambios de las fichas antes de publicar.");
        const plan = editorialPlan(catalog, await readEditorial());
        if (plan.token !== data.token || !plan.changes.length) throw problem(409, "Los datos de las fichas cambiaron. Volvé a revisar Sheets.");
        editorial = plan.changes;
      }
    }
    let photos;
    if (action === "publish") {
      const { draft } = await state();
      if (draft.version === data.version) photos = await freezePhotos(draft);
    }
    const result = await queueRelease({ actor, action, id: publishing ? null : data.id, version: data.version, liveHome: home, photos, visibility, editorial, master, catalog });
    if (result.dispatch) {
      try { await dispatchRelease(result.release.id); }
      catch {
        await dispatchFailure(result.release.id);
        if (visibility || editorial) return json(res, { release: { ...result.release, status: "failed" } }, 202);
        throw problem(503, "No se pudo iniciar la publicación en GitHub. El borrador se conservó.");
      }
    }
    return json(res, { release: result.release }, 202);
  } catch (error) {
    if (res.headersSent) { if (!res.writableEnded) res.destroy(); return; }
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    return json(res, { error: status === 500 ? "No se pudo completar la operación. Volvé a intentar." : error.message }, status);
  }
}
