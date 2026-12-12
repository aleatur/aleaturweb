import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import postgres from "postgres";
import { blankDraft, prepareDraft } from "../server/admin/drafts.mjs";
import { applyProductChanges, DEFAULT_HOME } from "../src/data/admin-content.js";
import { state, saveDraft, queueRelease, jobPayload, jobUpdate } from "../server/admin/publications.mjs";
import { visibilityCandidates, visibilityBatches } from "../src/admin/model.js";
import { visibilityRequest } from "../server/admin/visibility.mjs";
import { editorialPlan } from "../server/admin/editorial.mjs";
import { getSql } from "../server/admin/store.mjs";

const row = { id: "ALE-0001", name: "Prueba", brand: "Aleatur", category: "PERFUMES", image: "ALE-0001", publish: true };
const change = { id: row.id, before: row, after: { ...row, name: "Otro nombre" } };
const input = { ...blankDraft(), version: 0, products: [change] };

test("drafts keep unrelated master edits and reject conflicts in the edited field", () => {
  const latest = { ...row, brand: "Otra marca" };
  const prepared = prepareDraft(input, [latest], DEFAULT_HOME);
  assert.deepEqual(prepared.products[0], { id: row.id, before: latest, after: { ...latest, name: "Otro nombre" } });
  assert.throws(() => prepareDraft(input, [{ ...row, name: "Cambio externo" }], DEFAULT_HOME), { status: 409 });
  assert.throws(() => prepareDraft(input, [], DEFAULT_HOME), { status: 409 });
  assert.deepEqual(prepareDraft({ ...input, products: [{ ...change, after: row, reconcilePublish: true }] }, [row], DEFAULT_HOME).products[0].reconcilePublish, true);
  assert.throws(() => prepareDraft({ ...input, photos: [{ id: row.id, fileId: "invalid" }] }, [row], DEFAULT_HOME), { status: 400 });
  assert.deepEqual(applyProductChanges([], [change]), []);
  assert.equal(applyProductChanges([], [{ ...change, reconcilePublish: true }])[0].id, row.id);
});

test("an old draft can be edited and replayed without keeping presentation", () => {
  const before = { ...row, presentation: "4 × 25 ml" };
  const after = { ...before, name: "Nuevo nombre", presentation: "Otro envase" };
  const prepared = prepareDraft({ ...input, products: [{ id: row.id, before, after }] }, [row], DEFAULT_HOME);
  assert.deepEqual(prepared.products, [{ id: row.id, before: row, after: { ...row, name: "Nuevo nombre" } }]);
});

test("Postgres serializes draft writers, freezes releases, recovers retries and restores the last change", { skip: !process.env.ADMIN_TEST_DATABASE_URL }, async () => {
  const url = new URL(process.env.ADMIN_TEST_DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  const db = postgres(url.href, { max: 1 });
  const schema = "test_release_" + randomUUID().replaceAll("-", "");
  const base = "a".repeat(40), commit = "b".repeat(40);
  const actor = { sub: "test-owner" };
  await db`CREATE SCHEMA ${db(schema)}`;
  url.searchParams.set("options", "-c search_path=" + schema);
  process.env.DATABASE_URL = url.href;
  process.env.ADMIN_BASE_COMMIT = base;
  delete process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    const draft = (await state()).draft;
    const body = prepareDraft(input, [row], DEFAULT_HOME);
    const saves = await Promise.allSettled([saveDraft(draft.version, body, actor), saveDraft(draft.version, body, actor)]);
    assert.equal(saves.filter((s) => s.status === "fulfilled").length, 1);
    assert.equal(saves.find((s) => s.status === "rejected").reason.status, 409);
    const version = draft.version + 1;
    const publish = { actor, version, action: "publish", liveHome: DEFAULT_HOME };
    const queued = await queueRelease(publish);
    const id = queued.release.id;
    assert.equal(queued.dispatch, true);
    assert.equal((await queueRelease(publish)).dispatch, false);
    assert.deepEqual((await jobPayload(id)).products, body.products);
    await jobUpdate(id, { status: "syncing" });
    await jobUpdate(id, { status: "failed", error: "Drive" });
    await assert.rejects(saveDraft(version, blankDraft(), actor), { status: 409 });
    await assert.rejects(jobUpdate(id, { status: "processing" }), { status: 409 });
    assert.equal((await queueRelease({ actor, id, action: "retry" })).dispatch, true);
    await jobUpdate(id, { status: "verifying", commit });
    await jobUpdate(id, { status: "complete", commit });
    assert.deepEqual((await state()).draft, { ...blankDraft(), version: version + 1 });
    assert.equal((await queueRelease(publish)).dispatch, false);
    const rows = Array.from({ length: 145 }, (_, index) => ({ ...row, id: `ALE-${String(index + 1).padStart(4, "0")}`,
      image: `ALE-${String(index + 1).padStart(4, "0")}` }));
    const live = rows.map((product) => ({ ...product, publish: true }));
    const master = rows.map((product) => ({ ...product, publish: false }));
    // A prior global publication/restore still behaves as before.
    process.env.ADMIN_BASE_COMMIT = commit;
    const restore = await queueRelease({ actor, action: "restore", id, liveHome: DEFAULT_HOME });
    const inverse = await jobPayload(restore.release.id);
    assert.equal(inverse.restoreCommit, base);
    assert.deepEqual(inverse.products[0], { id: row.id, before: change.after, after: row });
    await jobUpdate(restore.release.id, { status: "complete", commit: base });

    const pending = { ...blankDraft(), home: { hero: { title: "Borrador" } },
      photos: [{ id: row.id, fileId: "held-photo" }],
      products: master.slice(0, 39).map((p, i) => ({ id: p.id, before: p,
        after: { ...p, ...(i < 5 ? {} : { name: "Conservar nombre" }), ...(i === 0 ? { notes: "Conservar notas" } : {}) },
        ...(i < 5 ? { reconcilePublish: true } : {}) })) };
    const draftAfterRestore = (await state()).draft;
    const saved = await saveDraft(draftAfterRestore.version, pending, actor);
    const items = [...visibilityCandidates(master, live, saved).values()];
    const args = { actor, action: "publish-visibility", version: saved.version, liveHome: DEFAULT_HOME, master, catalog: live };
    const five = visibilityRequest(items.slice(0, 5));
    const results = await Promise.all([queueRelease({ ...args, visibility: five }), queueRelease({ ...args, visibility: five })]);
    assert.equal(results.filter((result) => result.dispatch).length, 1);
    const selectiveId = results[0].release.id;
    assert.ok(results.every((result) => result.release.id === selectiveId));
    await assert.rejects(queueRelease({ ...args, visibility: visibilityRequest(items.slice(5, 10)) }), { status: 409 });
    const job = await jobPayload(selectiveId);
    assert.deepEqual(job.photos, []);
    assert.equal(job.home, null);
    assert.deepEqual(job.products.map((p) => p.id), five.map((p) => p.id));
    assert.ok(job.products.every((p) => p.after.notes === p.before.notes));
    await jobUpdate(selectiveId, { status: "syncing" });
    await jobUpdate(selectiveId, { status: "failed", error: "Google desconectado" });
    await assert.rejects(saveDraft(saved.version, blankDraft(), actor), { status: 409 });
    assert.equal((await queueRelease({ actor, id: selectiveId, action: "retry" })).release.id, selectiveId);
    assert.deepEqual((await jobPayload(selectiveId)).products, job.products);
    await jobUpdate(selectiveId, { status: "complete", commit });
    const remainder = (await state()).draft;
    assert.equal(remainder.version, saved.version + 1);
    assert.deepEqual(remainder.photos, pending.photos);
    assert.deepEqual(remainder.home, pending.home);
    assert.deepEqual(remainder.products.slice(1), pending.products.slice(5));
    assert.equal(remainder.products[0].after.notes, "Conservar notas");
    assert.equal(remainder.products[0].reconcilePublish, undefined);

    const batches = visibilityBatches(items);
    assert.deepEqual(batches.map((batch) => batch.length), [100, 45]);
    // A fresh plan includes rows still visible, tested against an isolated baseline.
    let current = live;
    let nextVersion = remainder.version;
    for (const batch of batches) {
      const result = await queueRelease({ ...args, version: nextVersion, catalog: current, visibility: visibilityRequest(batch) });
      const payload = await jobPayload(result.release.id);
      current = applyProductChanges(current, payload.products);
      await jobUpdate(result.release.id, { status: "complete", commit });
      nextVersion++;
    }
    assert.deepEqual(current, []);
    assert.equal((await state()).draft.version, nextVersion);

    const afterBatches = (await state()).draft;
    const editorial = editorialPlan([row], [{ id: row.id, masterCategory: "Perfume", volume: "55" }]).changes;
    const editorialArgs = { actor, action: "publish-editorial", version: nextVersion, liveHome: DEFAULT_HOME, editorial };
    const editorialJob = await queueRelease(editorialArgs);
    assert.equal(editorialJob.release.editorialCount, 1);
    assert.equal((await queueRelease(editorialArgs)).dispatch, false);
    const concurrentEditorial = await Promise.all([queueRelease(editorialArgs), queueRelease(editorialArgs)]);
    assert.ok(concurrentEditorial.every((result) => !result.dispatch && result.release.id === editorialJob.release.id));
    const otherProduct = { ...row, id: "ALE-0002", image: "ALE-0002" };
    const anotherEditorial = editorialPlan([otherProduct], [{ id: otherProduct.id, masterCategory: "Perfume", volume: "55" }]).changes;
    await assert.rejects(queueRelease({ ...editorialArgs, editorial: anotherEditorial }), { status: 409 });
    const editorialPayload = await jobPayload(editorialJob.release.id);
    assert.deepEqual(editorialPayload.editorial, editorial);
    assert.deepEqual(editorialPayload.products, []);
    assert.deepEqual(editorialPayload.photos, []);
    assert.equal(editorialPayload.home, null);
    const interrupted = await jobUpdate(editorialJob.release.id, { status: "failed", commit, error: "Callback interrupted after push" });
    assert.equal(interrupted.phase, "deploying");
    await assert.rejects(saveDraft(nextVersion, blankDraft(), actor), { status: 409 });
    assert.equal((await queueRelease({ actor, id: editorialJob.release.id, action: "retry" })).dispatch, true);
    assert.equal((await jobPayload(editorialJob.release.id)).previousCommit, commit);
    await assert.rejects(jobUpdate(editorialJob.release.id, { status: "verifying", commit: base }), { status: 409 });
    await jobUpdate(editorialJob.release.id, { status: "complete", commit });
    const afterEditorial = await state();
    assert.deepEqual(afterEditorial.draft, { ...afterBatches, version: nextVersion + 1 });
    assert.equal(afterEditorial.releases.find((entry) => entry.id === editorialJob.release.id).editorialCount, 1);
    assert.equal((await queueRelease(editorialArgs)).dispatch, false);


  } finally {
    await getSql().end();
    await db`DROP SCHEMA ${db(schema)} CASCADE`;
    await db.end();
  }
});
