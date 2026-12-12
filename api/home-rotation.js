import catalog from "../src/data/catalog.generated.json" with { type: "json" };
import { publishedHomeIds, rotationFromColumns, stockFromColumns } from "../src/data/home-rotation.js";
import { readHomeRotationColumns, readHomeStockColumns } from "../server/admin/google.mjs";

export default function handler(request, response) {
  return homeRotation(request, response, catalog);
}

export async function homeRotation(request, response, products) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.setHeader("Cache-Control", "no-store");
    return response.status(405).end();
  }
  try {
    const [[ids, publish, positions], stockColumns] = await Promise.all([
      readHomeRotationColumns(),
      readHomeStockColumns().catch((error) => {
        console.warn("Homepage stock read failed", error.code ?? error.name);
        return null;
      }),
    ]);
    const eligibleIds = publishedHomeIds(ids, publish, products);
    let stockIds = null;
    if (stockColumns) {
      try {
        const [codes, states] = stockColumns;
        stockIds = stockFromColumns(codes, states, eligibleIds);
      } catch {
        console.warn("Homepage stock columns are invalid");
      }
    }
    let pools = null;
    try {
      pools = rotationFromColumns(ids, publish, positions, products);
    } catch {
      console.warn("Homepage editorial positions are invalid");
    }
    response.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    response.setHeader("Vercel-CDN-Cache-Control", stockIds === null
      ? "public, s-maxage=15"
      : "public, s-maxage=120, stale-while-revalidate=60");
    return response.status(200).json({ pools, stockIds: stockIds ?? [], eligibleIds: [...eligibleIds] });
  } catch {
    response.setHeader("Cache-Control", "no-store");
    return response.status(503).json({ pools: null });
  }
}
