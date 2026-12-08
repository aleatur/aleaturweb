import catalog from "../src/data/catalog.generated.json" with { type: "json" };
import { rotationFromColumns } from "../src/data/home-rotation.js";
import { readHomeRotationColumns } from "../server/admin/google.mjs";

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.setHeader("Cache-Control", "no-store");
    return response.status(405).end();
  }
  try {
    const [ids, publish, positions] = await readHomeRotationColumns();
    const pools = rotationFromColumns(ids, publish, positions, catalog);
    response.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    response.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=120, stale-while-revalidate=60");
    return response.status(200).json({ pools });
  } catch {
    response.setHeader("Cache-Control", "no-store");
    return response.status(503).json({ pools: null });
  }
}
