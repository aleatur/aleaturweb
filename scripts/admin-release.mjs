import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, rm, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { applyProductChanges, validateHome } from "../src/data/admin-content.js";
import { applyEditorialPlan, assertEditorialPlan, revalidateFrozenEditorialPlan } from "../server/admin/editorial.mjs";
import { withoutCatalogPresentation } from "../src/data/catalog-fields.js";
import { prepareReleasePhotos } from "./admin-release-images.mjs";
import { getVercelImageOmissions } from "./lib/vercel-product-images.mjs";
import { deploymentMarker, snapshotRevision } from "./lib/deployment-revision.mjs";
import { validationEnvironment } from "./lib/validation-environment.mjs";

const execute = promisify(execFile);
const revisionPattern = /^[a-f0-9]{40}$/;
const releasePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const generatedFiles = new Set([
  "src/data/catalog.generated.json", "src/data/home.generated.json", "src/data/product-gallery.json", "src/data/product-image-widths.json",
  "docs/images/sources.json", "docs/images/outputs.json", "docs/images/gallery-sources.json", "docs/images/gallery-outputs.json", "public/admin-release.json",
]);

export function allowedReleasePath(file) {
  if (typeof file !== "string" || /[\u0000-\u001f\u007f]/.test(file)) return false;
  return generatedFiles.has(file)
    || /^public\/products\/(?:gallery\/|responsive\/)?ALE-\d{4}(?:-\d+)?\.(?:avif|webp)$/.test(file)
    || /^docs\/images\/gallery-masks\/ALE-\d{4}\.png$/.test(file);
}

function requireOrigin(value) {
  const url = new URL(value);
  assert.equal(url.protocol, "https:", "The administration origin must use HTTPS");
  assert.equal(url.origin, value.replace(/\/$/, ""), "Use only the administration origin");
  return url.origin;
}

export function validateReleaseJob(job, expectedId) {
  assert.ok(typeof expectedId === "string" && expectedId.length === 36 && releasePattern.test(expectedId), "Invalid release ID");
  assert.equal(job?.id, expectedId, "Release ID mismatch");
  assert.match(job.baseCommit, revisionPattern, "Invalid source revision");
  assert.equal(job.baseCommit.length, 40, "Invalid source revision length");
  assert.ok(Array.isArray(job.products) && Array.isArray(job.photos), "Missing release changes");
  for (const key of ["previousCommit", "restoreCommit", "restoreFromCommit"]) {
    if (job[key]) {
      assert.match(job[key], revisionPattern, `Invalid ${key}`);
      assert.equal(job[key].length, 40, `Invalid ${key} length`);
    }
  }
  if (job.restoreCommit) assert.ok(job.restoreFromCommit, "Restore needs the publication being reversed");
  if (job.editorial != null) {
    assertEditorialPlan(job.editorial, { allowRetired: true });
    assert.ok(!job.visibility && !job.restoreCommit && !job.home && !job.photos.length && !job.products.length,
      "Unexpected content in editorial publication");
  }
  if (job.visibility != null) {
    assert.ok(Array.isArray(job.visibility) && job.visibility.length > 0 && job.visibility.length <= 100, "Invalid visibility batch");
    assert.ok(!job.restoreCommit && !job.home && !job.photos.length, "Unexpected editorial content in visibility batch");
    const byId = new Map(job.visibility.map((item) => [item.id, item]));
    assert.equal(byId.size, job.visibility.length, "Duplicate visibility selection");
    assert.equal(job.products.length, byId.size, "Unexpected number of visibility changes");
    for (const change of job.products) {
      const reviewed = byId.get(change.id);
      assert.ok(reviewed && typeof reviewed.publish === "boolean" && change.reconcilePublish === true, "Unexpected visibility change");
      assert.equal(change.before?.publish, reviewed.master, "Visibility base differs from selection");
      assert.deepEqual(change.after, { ...change.before, publish: reviewed.publish }, "Unexpected fields in visibility change");
      byId.delete(change.id);
    }
  }
  return job;
}

async function privateRequest(origin, id, secret, payload) {
  const response = await fetch(`${origin}/api/admin?action=job&id=${encodeURIComponent(id)}`, {
    method: payload ? "POST" : "GET",
    headers: { Authorization: `Bearer ${secret}`, ...(payload ? { "Content-Type": "application/json" } : {}) },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`El panel no pudo confirmar la publicación (${response.status}).`);
  return response.json();
}

async function git(root, args, { binary = false } = {}) {
  const { stdout } = await execute("git", args, { cwd: root, maxBuffer: 32 * 1024 * 1024, encoding: binary ? "buffer" : "utf8", env: process.env });
  return binary ? stdout : stdout.trim();
}

async function readJson(root, file) {
  return JSON.parse(await readFile(path.join(root, file), "utf8"));
}

async function saveJson(root, file, value) {
  await writeFile(path.join(root, file), JSON.stringify(value, null, 2) + "\n");
}

export function publicationValidationArgs(script, photoIds) {
  const scoped = photoIds !== undefined && ["validate:images", "validate:gallery"].includes(script);
  return ["run", script, ...(scoped ? ["--", `--decode-ids=${photoIds.join(",")}`] : [])];
}

async function validateWorkspace(root, photoIds) {
  const scripts = ["validate:catalog", "test:catalog", "test:admin", "test:deployment", "validate:images", "validate:gallery", "test:images", "build:vercel", "test:sites", "test:metadata"];
  const environment = validationEnvironment();
  for (const script of scripts) {
    const started = Date.now();
    try {
      await execute(process.platform === "win32" ? "npm.cmd" : "npm", publicationValidationArgs(script, photoIds), { cwd: root, maxBuffer: 8 * 1024 * 1024, env: environment });
    } catch {
      throw new Error(`Falló la verificación ${script}. La versión pública anterior sigue disponible.`);
    }
    console.log(`Verified ${script} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  }
}

export async function assertCurrentMain(root, expected, stage, readMain = async () => {
  const remote = await git(root, ["ls-remote", "--exit-code", "origin", "refs/heads/main"]);
  return remote.split(/\s+/)[0];
}) {
  let actual;
  try { actual = await readMain(); } catch {
    throw new Error(`No se pudo consultar main ${stage}. Revisá la conexión con GitHub antes de volver a publicar.`);
  }
  assert.match(actual, revisionPattern, "GitHub no devolvió una revisión válida de main.");
  assert.equal(actual, expected, `Main cambió ${stage}. Revisá el borrador y volvé a publicarlo desde la versión actual.`);
}

export function publicationPushFailure(error) {
  // Git's stderr is used only to classify a failure; it can contain credentials/URLs.
  const detail = String(error?.stderr ?? "");
  if (/non-fast-forward|fetch first|stale info|cannot lock ref ['"]?refs\/heads\/main/i.test(detail)) {
    return "Main avanzó durante el envío a GitHub. Revisá el borrador y volvé a publicar desde la versión actual.";
  }
  if (/GH006|GH013|protected branch|repository rule/i.test(detail)) {
    return "GitHub rechazó el envío a main por las reglas del repositorio. Revisá los permisos de publicación.";
  }
  return "No se pudo confirmar el envío a main. Revisá el historial de GitHub antes de volver a publicar.";
}

export function assertPhotoValidationScope(files, photoIds) {
  const selected = new Set(photoIds);
  for (const file of files) {
    if (generatedFiles.has(file)) continue;
    const id = /ALE-\d{4}/.exec(file)?.[0];
    assert.ok(allowedReleasePath(file) && selected.has(id), "Hay un archivo de imagen modificado fuera de las fotos aprobadas.");
  }
}

async function changedReleaseFiles(root) {
  return [...new Set([
    ...(await git(root, ["diff", "--name-only", "--no-renames", "HEAD"])).split("\n"),
    ...(await git(root, ["ls-files", "--others", "--exclude-standard"])).split("\n"),
  ].filter(Boolean))];
}

async function pushPublication(root) {
  assert.ok(process.env.ALEATUR_GITHUB_PUSH_TOKEN, "Missing publication installation token");
  assert.match(await git(root, ["remote", "get-url", "origin"]), /^https:\/\/github\.com\/aleatur\/aleaturweb(?:\.git)?$/, "Unexpected publication repository");
  const directory = await mkdtemp(path.join(tmpdir(), "aleatur-git-credential-"));
  const askpass = path.join(directory, "askpass.sh");
  try {
    await writeFile(askpass, '#!/bin/sh\ncase "$1" in\n  *Username*) printf "%s" "x-access-token" ;;\n  *) printf "%s" "$ALEATUR_GITHUB_PUSH_TOKEN" ;;\nesac\n', { mode: 0o700 });
    await execute("git", ["push", "origin", "HEAD:main"], {
      cwd: root, maxBuffer: 1024 * 1024,
      env: { ...process.env, GIT_ASKPASS: askpass, GIT_TERMINAL_PROMPT: "0" },
    });
  } catch (error) {
    throw new Error(publicationPushFailure(error));
  } finally { await rm(directory, { recursive: true, force: true }); }
}

async function blobAt(root, commit, file) {
  try { return await git(root, ["rev-parse", `${commit}:${file}`]); } catch { return null; }
}

async function assertUnchangedInputs(root, job, head) {
  // Editorial publications recheck the reviewed fields for their selected IDs.
  if (head === job.baseCommit || job.editorial) return;
  const files = ["src/data/catalog.generated.json", "src/data/home.generated.json"];
  if (job.photos.length) files.push("docs/images/sources.json", "docs/images/gallery-sources.json", "docs/images/outputs.json", "docs/images/gallery-outputs.json");
  for (const file of files) {
    assert.equal(await blobAt(root, job.baseCommit, file), await blobAt(root, head, file), "El contenido publicado cambió desde que se preparó esta publicación. Revisá los cambios y volvé a publicar.");
  }
}

export async function assertRecoverablePublication(root, id, commit, head) {
  assert.match(commit, revisionPattern);
  assert.match(head, revisionPattern);
  const message = await git(root, ["show", "-s", "--format=%B", commit]);
  assert.ok(message.split("\n").includes(`Aleatur-Release: ${id}`), "La revisión no pertenece a esta publicación.");
  if (head === commit) return;
  try {
    await git(root, ["merge-base", "--is-ancestor", commit, head]);
    await git(root, ["diff", "--quiet", commit, head, "--", ...generatedFiles, "public/products", "docs/images/gallery-masks"]);
  } catch {
    throw new Error("El catálogo, la portada, las fotos o el historial cambiaron después de esta publicación. Revisá el historial antes de recuperarla.");
  }
}

export async function restorePublicationFiles(root, job) {
  const diff = await git(root, ["diff", "--name-only", "--no-renames", job.restoreCommit, job.restoreFromCommit]);
  const files = diff.split("\n").filter(Boolean);
  assert.ok(files.length, "The selected publication has no restorable files");
  assert.ok(files.every(allowedReleasePath), "The selected publication contains application code");
  for (const file of files) {
    if (file === "public/admin-release.json") continue;
    assert.equal(await blobAt(root, "HEAD", file), await blobAt(root, job.restoreFromCommit, file), "Hay cambios posteriores en los archivos de esta publicación. Revisalos antes de restaurar.");
  }
  for (const file of files) {
    if (file === "public/admin-release.json") continue;
    const destination = path.resolve(root, file);
    assert.ok(destination.startsWith(path.resolve(root) + path.sep), "Restore path escaped the checkout");
    if (await blobAt(root, job.restoreCommit, file)) {
      await mkdir(path.dirname(destination), { recursive: true });
      const stored = await git(root, ["show", `${job.restoreCommit}:${file}`], { binary: true });
      if (file === "src/data/catalog.generated.json") {
        const products = JSON.parse(stored);
        if (products.some((product) => Object.hasOwn(product, "presentation"))) {
          await saveJson(root, file, products.map(withoutCatalogPresentation));
          continue;
        }
      }
      await writeFile(destination, stored);
    } else {
      await rm(destination, { force: true });
    }
  }
  return files;
}

async function productionResponse(origin, file, releaseId, method = "GET") {
  const url = new URL(file, origin);
  url.searchParams.set("release", releaseId);
  return fetch(url, { method, cache: "no-store", signal: AbortSignal.timeout(20000) });
}

async function readProductionMarker(origin, id) {
  const response = await productionResponse(origin, "/admin-release.json", id);
  assert.equal(response.status, 200, "La tienda todavía no informa su versión.");
  return response.json();
}

async function verifyStorefront(origin, id, marker, actualMarker) {
  assert.equal(actualMarker.id, marker.id, "La tienda informa otra publicación.");
  assert.equal(actualMarker.catalogSha256, marker.catalogSha256, "La tienda informa otra revisión del catálogo.");
  assert.equal(actualMarker.homeSha256, marker.homeSha256, "La tienda informa otra revisión de la portada.");
  for (const [route, name, digest] of [["/", "home", marker.homeSha256], ["/catalogo", "catalog", marker.catalogSha256]]) {
    const response = await productionResponse(origin, route, id);
    assert.equal(response.status, 200, `La página ${route} todavía no está disponible.`);
    assert.ok((await response.text()).includes(`<meta name="aleatur-${name}-revision" content="${digest}"`),
      `La página ${route} todavía muestra otra revisión.`);
  }
}

export async function assertProductionBaseline(origin, id, baseline) {
  try {
    const key = `before-${id}`;
    const marker = await readProductionMarker(origin, key);
    await verifyStorefront(origin, key, baseline, marker);
  } catch {
    throw new Error("No se pudo confirmar que la portada y el catálogo en producción coincidan con main. Revisá el despliegue antes de reintentar.");
  }
}

// This public status is advisory. Only the actual storefront can confirm success.
export async function deploymentFailed(commit) {
  if (!revisionPattern.test(commit)) return false;
  try {
    const response = await fetch(`https://api.github.com/repos/aleatur/aleaturweb/commits/${commit}/status`, {
      headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const status = await response.json();
    if (status.sha !== commit) return false;
    return status.statuses.some((entry) => entry.context === "Vercel" && ["error", "failure"].includes(entry.state));
  } catch { return false; }
}

export async function verifyProduction({ root, origin, id, commit, photoIds = [], productIds = [], visibilityIds = [], timeoutMs = 12 * 60 * 1000, intervalMs = 10000 }) {
  const marker = await deploymentMarker(root);
  assert.equal(marker.id, id, "El contenido preparado ya no coincide con esta publicación.");
  const until = Date.now() + timeoutMs;
  let nextStatusCheck = Date.now() + 30000;
  let actualMarker;
  while (Date.now() < until) {
    try {
      const candidate = await readProductionMarker(origin, id);
      if (candidate.id === id) { actualMarker = candidate; break; }
    } catch { /* The previous deployment can remain active while Vercel builds. */ }
    if (commit && Date.now() >= nextStatusCheck) {
      if (await deploymentFailed(commit)) {
        throw new Error("Vercel informó que falló el despliegue. Revisá el error y volvé a desplegar la versión en Vercel antes de reintentar la verificación.");
      }
      nextStatusCheck = Date.now() + 60000;
    }
    await pause(Math.min(intervalMs, Math.max(0, until - Date.now())));
  }
  assert.ok(actualMarker, "La tienda todavía no sirve esta versión. Revisá el despliegue en Vercel y reintentá la verificación desde el panel.");
  await verifyStorefront(origin, id, marker, actualMarker);
  const catalog = await readJson(root, "src/data/catalog.generated.json");
  const current = new Set(catalog.filter((product) => product.publish).map((product) => product.id));
  const affected = [...new Set([...productIds, ...visibilityIds])];
  const visibility = new Set(visibilityIds);
  async function verifyProduct(productId) {
    assert.match(productId, /^ALE-\d{4}$/, "Código de producto inválido.");
    const response = await productionResponse(origin, `/producto/${productId}`, id);
    if (current.has(productId)) {
      assert.equal(response.status, 200, `La ficha ${productId} no está disponible.`);
      assert.ok((await response.text()).includes(`/products/${productId}.webp`), `La ficha ${productId} tiene otra foto social.`);
    } else assert.equal(response.status, 404, `La ficha ${productId} todavía sigue pública.`);
    if (visibility.has(productId)) {
      for (const format of ["avif", "webp"]) {
        const asset = await productionResponse(origin, `/products/${productId}.${format}`, id, "HEAD");
        if (current.has(productId)) {
          assert.equal(asset.status, 200, `Falta la foto ${format} de ${productId}.`);
          assert.equal(asset.headers.get("content-type")?.split(";")[0], `image/${format}`, `Formato incorrecto para ${productId}.`);
        } else assert.equal(asset.status, 404, `La foto ${format} de ${productId} todavía sigue pública.`);
      }
    }
  }
  for (let offset = 0; offset < affected.length; offset += 4) {
    await Promise.all(affected.slice(offset, offset + 4).map(verifyProduct));
  }
  const result = { products: affected.length, photos: photoIds.length, verifiedFiles: 0 };
  if (!photoIds.length) return result;
  const omittedImages = await getVercelImageOmissions(root, undefined, photoIds);
  for (const manifest of ["docs/images/outputs.json", "docs/images/gallery-outputs.json"]) {
    const records = (await readJson(root, manifest)).products.filter((product) => photoIds.includes(product.id));
    for (const record of records) {
      for (const file of record.files) {
        if (omittedImages.has(file.path)) continue;
        const response = await productionResponse(origin, `/${file.path}`, id);
        assert.equal(response.status, 200, `Falta la foto ${record.id}.`);
        assert.match(response.headers.get("content-type") ?? "", /^image\//, `La foto ${record.id} tiene un formato incorrecto.`);
        assert.equal(hash(Buffer.from(await response.arrayBuffer())), file.sha256, `La foto ${record.id} todavía muestra otra versión.`);
        result.verifiedFiles++;
      }
    }
  }
  return result;
}

function safeFailure(error) {
  if (error?.code === "ERR_ASSERTION") return String(error.message).split("\n")[0].slice(0,400);
  if (error instanceof Error && !error.cmd && !error.stdout && !error.stderr) return error.message.slice(0,400);
  return "La publicación se interrumpió. Reintentá desde el panel para recuperar el estado.";
}

export function releaseOrigins(adminOrigin, publicOrigin = process.env.PUBLIC_ORIGIN || "https://www.aleaturperfumes.com.ar") {
  const origins = { admin: requireOrigin(adminOrigin), public: requireOrigin(publicOrigin) };
  assert.notEqual(origins.admin, origins.public, "Administration and storefront need separate origins");
  return origins;
}

export async function runRelease({ root, id, adminOrigin = process.env.ADMIN_ORIGIN, publicOrigin, secret = process.env.ALEATUR_JOB_SECRET }) {
  assert.ok(secret && secret.length >= 32, "Missing publication callback secret");
  const origins = releaseOrigins(adminOrigin, publicOrigin);
  assert.ok(typeof id === "string" && id.length === 36 && releasePattern.test(id), "Invalid release ID");
  const notify = (body) => privateRequest(origins.admin, id, secret, body);
  let pushedCommit;
  let synced = false;
  try {
    const job = validateReleaseJob(await privateRequest(origins.admin, id, secret), id);
    if (job.status === "complete") return;
    let photoIds = job.photos.map((photo) => photo.id);
    if (job.restoreCommit) {
      // The published commit can follow a code-only update since the draft was reviewed.
      job.restoreCommit = await git(root, ["rev-parse", `${job.restoreFromCommit}^1`]);
      const restoredFiles = (await git(root, ["diff", "--name-only", "--no-renames", job.restoreCommit, job.restoreFromCommit])).split("\n");
      photoIds = [...new Set(restoredFiles.filter((file) => file.startsWith("public/products/")).map((file) => /ALE-\d{4}/.exec(file)?.[0]).filter(Boolean))];
    }
    const { readMaster, readEditorial, writeMasterChanges, readPhoto, archivePhoto } = await import("../server/admin/google.mjs");
    await git(root, ["fetch", "origin", "main"]);
    const head = await git(root, ["rev-parse", "HEAD"]);
    assert.equal(head, await git(root, ["rev-parse", "origin/main"]), "La rama principal cambió al iniciar. Reintentá la publicación.");
    const trailer = `Aleatur-Release: ${id}`;
    const found = await git(root, ["log", "-1", "--format=%H", "--fixed-strings", `--grep=${trailer}`, "origin/main"]);
    if (job.previousCommit || found) {
      pushedCommit = job.previousCommit ?? found;
      await assertRecoverablePublication(root, id, pushedCommit, head);
    } else {
      await notify({ status: "processing" });
      await assertUnchangedInputs(root, job, head);
      const previousMarker = await deploymentMarker(root);
      const baseline = await readJson(root, "src/data/catalog.generated.json");
      const beforeHome = await readJson(root, "src/data/home.generated.json");
      // Read access and scope are checked before encoding or changing the master sheet.
      if (!job.editorial) await readMaster();
      await assertCurrentMain(root, head, "antes de preparar los cambios");
      if (job.restoreCommit) {
        const restored = await restorePublicationFiles(root, job);
        photoIds = [...new Set(restored.filter((file) => file.startsWith("public/products/")).map((file) => /ALE-\d{4}/.exec(file)?.[0]).filter(Boolean))];
      } else if (job.editorial) {
        revalidateFrozenEditorialPlan(baseline, await readEditorial(), job.editorial);
        await saveJson(root, "src/data/catalog.generated.json", applyEditorialPlan(baseline, job.editorial));
      } else {
        const products = applyProductChanges(baseline, job.products);
        await prepareReleasePhotos({ root, photos: job.photos, products, readPhoto, releaseId: id });
        await saveJson(root, "src/data/catalog.generated.json", products);
        await saveJson(root, "src/data/home.generated.json", validateHome(job.home ?? beforeHome));
      }
      await saveJson(root, "public/admin-release.json", { id, ...await snapshotRevision(root) });
      await assertCurrentMain(root, head, "antes de validar");
      const photoScope = job.restoreCommit ? undefined : photoIds;
      if (photoScope !== undefined) assertPhotoValidationScope(await changedReleaseFiles(root), photoScope);
      await notify({ status: "validating" });
      await validateWorkspace(root, photoScope);
      const files = await changedReleaseFiles(root);
      if (photoScope !== undefined) assertPhotoValidationScope(files, photoScope);
      assert.ok(files.length && files.every(allowedReleasePath), "La publicación incluye archivos fuera del catálogo.");
      await assertProductionBaseline(origins.public, id, previousMarker);
      await assertCurrentMain(root, head, "antes de sincronizar");
      if (job.editorial) {
        revalidateFrozenEditorialPlan(baseline, await readEditorial(), job.editorial);
      } else {
        await writeMasterChanges(job.products, { visibilityOnly: Array.isArray(job.visibility), beforeWrite: () => notify({ status: "syncing" }) });
      }
      synced = true;
      try {
        await git(root, ["add", "--", ...files]);
        await git(root, ["diff", "--cached", "--check"]);
        await git(root, ["-c", "user.name=Aleatur Admin", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com", "commit", "-m", job.restoreCommit ? "fix: restore catalog publication" : "feat: publish catalog changes", "-m", trailer]);
      } catch {
        throw new Error("No se pudo preparar el commit del catálogo. Los cambios no se enviaron a GitHub; revisá los archivos del borrador.");
      }
      const preparedCommit = await git(root, ["rev-parse", "HEAD"]);
      await assertCurrentMain(root, head, "antes del envío a GitHub");
      await pushPublication(root);
      pushedCommit = preparedCommit;
    }
    await notify({ status: "deploying", commit: pushedCommit, synced: true });
    await notify({ status: "verifying", commit: pushedCommit, synced: true });
    const visibilityIds = job.products.filter((change) => change.reconcilePublish || change.before?.publish !== change.after.publish)
      .map((change) => change.id);
    const result = await verifyProduction({
      root, origin: origins.public, id, commit: job.previousCommit || found ? head : pushedCommit,
      photoIds, visibilityIds, productIds: (job.editorial ?? job.products).map((change) => change.id),
    });
    const archiveErrors = [];
    for (const photo of job.photos) {
      try { await archivePhoto(photo.fileId); } catch { archiveErrors.push(photo.id); }
    }
    await notify({ status: "complete", commit: pushedCommit, synced: true, verification: result, archivePending: archiveErrors });
  } catch (error) {
    try { await notify({ status: "failed", ...(pushedCommit ? { commit: pushedCommit } : {}), synced, error: safeFailure(error) }); } catch { /* The original failure remains the job result if callback delivery also fails. */ }
    throw new Error(safeFailure(error));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runRelease({ root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), id: process.env.ALEATUR_RELEASE_ID })
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}
