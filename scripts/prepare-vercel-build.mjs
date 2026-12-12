import assert from "node:assert/strict";
import { readFile, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getVercelImageOmissions } from "./lib/vercel-product-images.mjs";

// Estimate three full builds per day under the project's 30-day policy.
// Only Vercel knows which versions are actually retained across the team.
export function storageProjection(bytes) {
  const target = 8_000_000_000;
  const projected = bytes * 90;
  return { projected, capacity: Math.floor(target / bytes), warn: projected >= target };
}

export async function inspectVercelBuild(root) {
  const output = path.join(root, "dist/client");
  const catalog = JSON.parse(await readFile(path.join(root, "src/data/catalog.generated.json"), "utf8"));
  const published = new Set(catalog.filter((item) => item.publish).map((item) => item.id));
  const required = new Set([...published].flatMap((id) => [`products/${id}.avif`, `products/${id}.webp`]));
  const result = { files: 0, bytes: 0 };
  for (const entry of await readdir(output, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const relative = path.relative(output, file).split(path.sep).join("/");
    const id = /^products\/(?:.*\/)?(ALE-\d{4})(?:-\d+)?\.(?:avif|webp)$/.exec(relative)?.[1];
    if (id) assert.ok(published.has(id), `Unpublished product image in deployment: ${relative}`);
    const { size } = await stat(file);
    if (size > 0) required.delete(relative);
    result.files++;
    result.bytes += size;
  }
  assert.equal(required.size, 0, `Missing canonical product image: ${required.values().next().value}`);
  return result;
}

export async function prepareVercelBuild(root) {
  const output = path.join(root, "dist/client");
  const omitted = await getVercelImageOmissions(root, output);
  const result = { files: 0, bytes: 0 };
  for (const file of omitted) {
    const target = path.join(output, file);
    let info;
    try {
      info = await stat(target);
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    await rm(target);
    result.files++;
    result.bytes += info.size;
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const result = await prepareVercelBuild(root);
  const retained = await inspectVercelBuild(root);
  console.log(`Vercel package contains ${retained.files} files (${(retained.bytes / 1e6).toFixed(2)} MB). Omitted ${result.files} unused image files (${(result.bytes / 1e6).toFixed(2)} MB).`);
  const { projected, capacity, warn } = storageProjection(retained.bytes);
  const prefix = warn && process.env.GITHUB_ACTIONS === "true" ? "::warning::" : "";
  console.log(`${prefix}Static storage estimate for 90 copies: ${(projected / 1e9).toFixed(2)} GB. An 8 GB budget fits ${capacity} copies. Check Vercel Usage for actual storage.`);
}
