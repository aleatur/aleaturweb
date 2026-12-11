import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { parsePhotoMigration } from "../server/admin/photo-migration.mjs";

const fixture = {
  version: 1,
  photosFolder: "perfume_copy_folder",
  materialFolder: "master_copy_folder",
  photos: [
    ["original_001", "copy_0000001", "photos", "a".repeat(64)],
    ["original_002", "copy_0000002", "material", "b".repeat(64)],
  ],
};
const hash = (text) => createHash("sha256").update(text).digest("hex");

test("photo migration resolves legacy IDs to reviewed copies in the right folders", () => {
  const data = JSON.stringify(fixture);
  const result = parsePhotoMigration("\uFEFF" + data + "\r\n", hash(data), ["active_folder", "pending_folder"]);
  assert.deepEqual(result.byOld.get("original_001"), { id: "copy_0000001", parent: "perfume_copy_folder", sha256: "a".repeat(64) });
  assert.equal(result.byNew.get("copy_0000002"), result.byOld.get("original_002"));
});

test("photo migration rejects changed content, alias chains and overlapping folders", () => {
  const data = JSON.stringify(fixture);
  assert.throws(() => parsePhotoMigration(data, "c".repeat(64)), /checksum/);
  assert.throws(() => parsePhotoMigration(data, hash(data), ["perfume_copy_folder"]), /Invalid/);
  const chain = JSON.stringify({ ...fixture, photos: [...fixture.photos, ["copy_0000001", "copy_0000003", "photos", "c".repeat(64)]] });
  assert.throws(() => parsePhotoMigration(chain, hash(chain)), /conflicting/);
});
