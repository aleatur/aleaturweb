import { rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getVercelImageOmissions } from "./lib/vercel-product-images.mjs";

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
  console.log(`Prepared Vercel build: omitted ${result.files} square variants (${(result.bytes / 1e6).toFixed(2)} MB) covered by gallery images.`);
}
