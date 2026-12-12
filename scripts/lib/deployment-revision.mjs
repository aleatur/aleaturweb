import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

export async function snapshotRevision(root) {
  async function digest(name) {
    const content = await readFile(path.join(root, "src/data", name + ".generated.json"), "utf8");
    // Fingerprint the same Git text on Windows checkouts and Linux builds.
    return createHash("sha256").update(content.replaceAll("\r\n", "\n")).digest("hex");
  }
  return { catalogSha256: await digest("catalog"), homeSha256: await digest("home") };
}

export async function deploymentMarker(root) {
  const receipt = JSON.parse(await readFile(path.join(root, "public/admin-release.json"), "utf8"));
  const revision = await snapshotRevision(root);
  const matches = receipt.catalogSha256 === revision.catalogSha256 && receipt.homeSha256 === revision.homeSha256;
  // A direct catalog update must never claim the last panel publication's ID.
  return { id: matches ? receipt.id : null, ...revision };
}
