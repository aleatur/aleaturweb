import { isDeepStrictEqual } from "node:util";
import { freezeVisibility, keepUnpublishedDraft } from "./visibility.mjs";
import { assertEditorialPlan, editorialToken } from "./editorial.mjs";
import { randomUUID } from "node:crypto";
import { getSql } from "./store.mjs";
import { blankDraft, assertNotEmpty, problem } from "./drafts.mjs";

const phases = ["queued", "processing", "validating", "syncing", "deploying", "verifying", "complete"];
let schema;

async function db() {
  const sql = getSql();
  schema ??= sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(1679870442)`;
    await tx`CREATE TABLE IF NOT EXISTS aleatur_editorial_draft (
      singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
      version integer NOT NULL DEFAULT 0, body jsonb NOT NULL,
      updated_by text, updated_at timestamptz NOT NULL DEFAULT now()
    )`;
    await tx`CREATE TABLE IF NOT EXISTS aleatur_editorial_release (
      id uuid PRIMARY KEY, version integer NOT NULL, payload jsonb NOT NULL,
      actor text NOT NULL, status text NOT NULL, phase text NOT NULL,
      commit_sha text, error text, created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
    await tx`ALTER TABLE aleatur_editorial_release ADD COLUMN IF NOT EXISTS archive_pending jsonb NOT NULL DEFAULT '[]'::jsonb`;
    await tx`ALTER TABLE aleatur_editorial_release ADD COLUMN IF NOT EXISTS verification jsonb`;
    await tx`INSERT INTO aleatur_editorial_draft(singleton,body)
      VALUES(true,${tx.json(blankDraft())}) ON CONFLICT DO NOTHING`;
  }).catch((e) => { schema = undefined; throw e; });
  await schema;
  return sql;
}

function summary(row) {
  if (!row) return null;
  return { id: row.id, status: row.status, phase: row.phase, commit: row.commit_sha, error: row.error,
    createdAt: row.created_at, updatedAt: row.updated_at, actor: row.actor, version: row.version,
    archivePending: row.archive_pending ?? [], verification: row.verification ?? null,
    visibilityCount: row.visibility_count ?? row.payload?.visibility?.length ?? null,
    editorialCount: row.editorial_count ?? row.payload?.editorial?.length ?? null,
    restoredId: row.restored_id ?? row.payload?.restoredId ?? null };
}

export async function state() {
  const sql = await db();
  const [[d], releases] = await Promise.all([
    sql`SELECT version,body FROM aleatur_editorial_draft WHERE singleton`,
    sql`SELECT id,version,actor,status,phase,commit_sha,error,created_at,updated_at,archive_pending,verification,payload->>'restoredId' AS restored_id,
        jsonb_array_length(payload->'visibility') AS visibility_count, jsonb_array_length(payload->'editorial') AS editorial_count
        FROM aleatur_editorial_release ORDER BY created_at DESC LIMIT 40`,
  ]);
  return { draft: { ...d.body, version: d.version }, releases: releases.map(summary) };
}

async function lockDraft(tx) {
  const [row] = await tx`SELECT * FROM aleatur_editorial_draft WHERE singleton FOR UPDATE`;
  return row;
}

async function checkAvailable(tx, except = null) {
  const rows = await tx`SELECT id,status,phase FROM aleatur_editorial_release
    WHERE status <> 'complete' AND (status <> 'failed' OR phase IN ('syncing','deploying','verifying'))`;
  if (rows.some((r) => r.id !== except)) throw problem(409, "Hay una publicación en curso o pendiente de recuperación.");
}

export async function saveDraft(version, body, actor) {
  const sql = await db();
  return sql.begin(async (tx) => {
    const d = await lockDraft(tx);
    await checkAvailable(tx);
    if (d.version !== version) throw problem(409, "Otra persona cambió el borrador. Actualizá el panel.");
    const [next] = await tx`UPDATE aleatur_editorial_draft SET body=${tx.json(body)},version=version+1,
      updated_by=${actor.sub},updated_at=now() WHERE singleton RETURNING version`;
    return { ...body, version: next.version };
  });
}

function baseRevision() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA || process.env.ADMIN_BASE_COMMIT;
  if (!/^[a-f0-9]{40}$/.test(sha || "")) throw problem(503, "Falta identificar la revisión desplegada.");
  return sha;
}

function reverseChanges(changes) {
  return changes.map(({ id, before, after, reconcilePublish }) => ({
    id, before: after, after: before || { ...after, publish: false },
    ...(reconcilePublish ? { reconcilePublish: true } : {}),
  }));
}

export async function queueRelease({ actor, version, id, action, liveHome, photos, visibility, editorial, master, catalog }) {
  const sql = await db();
  return sql.begin(async (tx) => {
    const d = await lockDraft(tx);
    const [previous] = id ? await tx`SELECT * FROM aleatur_editorial_release WHERE id=${id}` : [];
    if (id && !previous) throw problem(404, "Publicación inexistente.");
    if (action === "retry") {
      if (previous.status === "complete") return { release: summary(previous), dispatch: false };
      if (previous.status !== "failed" && Date.now() - new Date(previous.updated_at).getTime() < 10 * 60 * 1000) {
        return { release: summary(previous), dispatch: false };
      }
      if (previous.version !== d.version) throw problem(409, "El borrador ya cambió. Revisá y publicá la nueva versión.");
      await checkAvailable(tx, previous.id);
      const [row] = await tx`UPDATE aleatur_editorial_release SET status='queued',error=NULL,
        updated_at=now() WHERE id=${previous.id} RETURNING *`;
      return { release: summary(row), dispatch: true };
    }
    if (action === "publish" || action === "publish-visibility" || action === "publish-editorial") {
      const [existing] = await tx`SELECT * FROM aleatur_editorial_release WHERE version=${version}
        AND NOT (payload ? 'restoredId') AND status <> 'failed' ORDER BY created_at DESC LIMIT 1`;
      if (existing) {
        if (!isDeepStrictEqual(existing.payload.visibility ?? null, visibility ?? null) ||
            (existing.payload.editorial ? editorialToken(existing.payload.editorial) : null) !== (editorial ? editorialToken(editorial) : null)) {
          throw problem(409, "Otra publicación ya tomó esta versión. Actualizá el panel antes de continuar.");
        }
        return { release: summary(existing), dispatch: false };
      }
      if (d.version !== version) throw problem(409, "Revisá la versión actual del borrador.");
    }
    await checkAvailable(tx);
    const baseCommit = baseRevision();
    let payload = { ...d.body, photos: photos ?? d.body.photos, baseCommit, homeBefore: liveHome };
    if (action === "publish-visibility") {
      payload = { ...blankDraft(), visibility, baseCommit, homeBefore: liveHome,
        products: freezeVisibility(visibility, d.body, master, catalog) };
    } else if (action === "publish-editorial") {
      assertEditorialPlan(editorial);
      payload = { ...blankDraft(), editorial, baseCommit, homeBefore: liveHome };
    } else if (action === "restore") {
      if (d.body.products.length || d.body.photos.length || d.body.home) throw problem(409, "Resolvé el borrador antes de restaurar.");
      const [latest] = await tx`SELECT id FROM aleatur_editorial_release WHERE status='complete' ORDER BY updated_at DESC LIMIT 1`;
      if (previous.status !== "complete" || latest?.id !== previous.id || previous.commit_sha !== baseCommit) {
        throw problem(409, "Solo se puede restaurar la última publicación que sigue en producción.");
      }
      payload = { ...payload, products: reverseChanges(previous.payload.products),
        home: previous.payload.home ? previous.payload.homeBefore : null, photos: [],
        restoreCommit: previous.payload.baseCommit, restoreFromCommit: previous.commit_sha, restoredId: previous.id };
    } else {
      assertNotEmpty(d.body);
    }
    const rid = randomUUID();
    const [row] = await tx`INSERT INTO aleatur_editorial_release(id,version,payload,actor,status,phase)
      VALUES(${rid},${d.version},${tx.json(payload)},${actor.sub},'queued','queued') RETURNING *`;
    return { release: summary(row), dispatch: true };
  });
}

export async function jobPayload(id) {
  const sql = await db();
  const [r] = await sql`SELECT * FROM aleatur_editorial_release WHERE id=${id}`;
  if (!r) throw problem(404, "Publicación inexistente.");
  return { ...r.payload, id: r.id, previousCommit: r.commit_sha, status: r.status };
}

export async function jobUpdate(id, update) {
  if (![...phases.slice(1), "failed"].includes(update.status) ||
      (update.commit != null && !/^[a-f0-9]{40}$/.test(update.commit))) throw problem(400, "Actualización de publicación inválida.");
  const sql = await db();
  return sql.begin(async (tx) => {
    const d = await lockDraft(tx);
    const [r] = await tx`SELECT * FROM aleatur_editorial_release WHERE id=${id} FOR UPDATE`;
    if (!r) throw problem(404, "Publicación inexistente.");
    if (r.status === "complete") return summary(r);
    if (r.status === "failed") {
      if (update.status === "failed") return summary(r);
      throw problem(409, "Reintentá esta publicación desde el panel.");
    }
    if (r.version !== d.version) throw problem(409, "La versión del borrador cambió.");
    if (r.commit_sha && update.commit && r.commit_sha !== update.commit) throw problem(409, "El commit de esta publicación ya está registrado.");
    if (update.status === "complete" && !(r.commit_sha || update.commit)) throw problem(409, "Falta el commit verificado.");
    // Keep the furthest durable phase even when a recovery run repeats validation.
    // A push can succeed even if its first callback was lost.
    const committed = r.commit_sha || update.commit;
    const phase = phases[Math.max(phases.indexOf(r.phase), phases.indexOf(update.status), committed ? phases.indexOf("deploying") : 0)];
    const archive = update.status === "complete" && Array.isArray(update.archivePending)
      ? [...new Set(update.archivePending)].filter((code) => r.payload.photos.some((photo) => photo.id === code)) : [];
    let receipt = null;
    if (update.status === "complete" && update.verification) {
      receipt = Object.fromEntries(["products","photos","verifiedFiles"].map((key) => [key, update.verification[key]]));
      if (Object.values(receipt).some((value) => !Number.isSafeInteger(value) || value < 0)) throw problem(400, "Verificación de publicación inválida.");
    }
    const [row] = await tx`UPDATE aleatur_editorial_release SET status=${update.status},phase=${phase},archive_pending=${tx.json(archive)},
      verification=${receipt ? tx.json(receipt) : null},
      commit_sha=COALESCE(commit_sha,${update.commit || null}),error=${update.status === "failed" ?
        String(update.error || "No se pudo completar la publicación.").slice(0,600) : null},updated_at=now()
      WHERE id=${id} RETURNING *`;
    if (row.status === "complete" && d.version === r.version) {
      const remainder = r.payload.editorial ? d.body : r.payload.visibility ? keepUnpublishedDraft(d.body, r.payload.products) : blankDraft();
      await tx`UPDATE aleatur_editorial_draft SET version=version+1,body=${tx.json(remainder)},updated_at=now() WHERE singleton`;
    }
    return summary(row);
  });
}

export async function dispatchFailure(id) {
  const sql = await db();
  await sql`UPDATE aleatur_editorial_release SET status='failed',error='No se pudo iniciar el trabajo en GitHub. Podés reintentar.',
    updated_at=now() WHERE id=${id} AND status='queued'`;
}
