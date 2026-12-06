import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import postgres from "postgres";
import { blankDraft, prepareDraft } from "../server/admin/drafts.mjs";
import { applyProductChanges, DEFAULT_HOME } from "../src/data/admin-content.js";
import { state, saveDraft, queueRelease, jobPayload, jobUpdate } from "../server/admin/publications.mjs";
import { getSql } from "../server/admin/store.mjs";

const row = { id: "ALE-0001", name: "Prueba", brand: "Aleatur", category: "PERFUMES", image: "ALE-0001", publish: true, priority: null };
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
    process.env.ADMIN_BASE_COMMIT = commit;
    const restore = await queueRelease({ actor, action: "restore", id, liveHome: DEFAULT_HOME });
    const inverse = await jobPayload(restore.release.id);
    assert.equal(inverse.restoreCommit, base);
    assert.deepEqual(inverse.products[0], { id: row.id, before: change.after, after: row });
  } finally {
    await getSql().end();
    await db`DROP SCHEMA ${db(schema)} CASCADE`;
    await db.end();
  }
});
