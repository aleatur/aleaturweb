import { createHash } from "node:crypto";

const driveId = /^[\w-]{10,128}$/;
const checksum = /^[a-f0-9]{64}$/;

export function parsePhotoMigration(raw, digest, reservedFolders = []) {
  const data = raw.trim();
  if (data.length > 500_000 || createHash("sha256").update(data).digest("hex") !== digest) throw new Error("Photo migration checksum mismatch");
  const { version, photosFolder, materialFolder, photos } = JSON.parse(data);
  if (version !== 1 || !driveId.test(photosFolder ?? "") || !driveId.test(materialFolder ?? "") ||
      photosFolder === materialFolder || reservedFolders.includes(photosFolder) || reservedFolders.includes(materialFolder) ||
      !Array.isArray(photos) || photos.length === 0 || photos.length > 10_000) throw new Error("Invalid photo migration");
  const byOld = new Map();
  const byNew = new Map();
  for (const entry of photos) {
    if (!Array.isArray(entry) || entry.length !== 4) throw new Error("Invalid photo migration record");
    const [oldId, id, kind, sha256] = entry;
    if (!driveId.test(oldId ?? "") || !driveId.test(id ?? "") || oldId === id ||
        !["photos", "material"].includes(kind) || !checksum.test(sha256 ?? "") ||
        byOld.has(oldId) || byNew.has(id) || byOld.has(id) || byNew.has(oldId)) throw new Error("Invalid or conflicting photo migration reference");
    const migration = Object.freeze({ id, parent: kind === "photos" ? photosFolder : materialFolder, sha256 });
    byOld.set(oldId, migration);
    byNew.set(id, migration);
  }
  return { photosFolder, byOld, byNew };
}
