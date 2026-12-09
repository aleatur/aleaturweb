import { useEffect, useState } from "react";
import { HomePage } from "./HomePage.jsx";
import { pickHomeRotation, pickStockHomeRotation } from "../data/home-rotation.js";
import { products } from "../data/products.js";

const previousKey = "aleatur.home.previous-products";

export function RotatingHomePage() {
  const [selection, setSelection] = useState(undefined);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    let active = true;
    (async () => {
      let next = null;
      let previous;
      try {
        const response = await fetch("/api/home-rotation", { credentials: "omit", signal: controller.signal });
        if (response.ok) {
          const { pools, stockIds } = await response.json();
          try { previous = JSON.parse(sessionStorage.getItem(previousKey)); } catch { /* Storage is optional. */ }
          const savedIds = Array.isArray(previous) ? previous : previous?.ids;
          const previousIds = Array.isArray(savedIds) ? savedIds : [];
          if (active) next = pickStockHomeRotation(stockIds, pools, products, previousIds)
            ?? pickHomeRotation(pools, products, previousIds);
        }
        if (active && next) {
          const previousIndex = previous?.wideOnlyFeaturedIndex;
          const featuredCount = next.featured.length;
          const wideOnlyFeaturedIndex = next.wideOnlyFeaturedIndex ?? (
            Number.isInteger(previousIndex) && previousIndex >= 0 && previousIndex < featuredCount
              ? (previousIndex + 1) % featuredCount
              : Math.floor(Math.random() * featuredCount)
          );
          next = { ...next, wideOnlyFeaturedIndex };
          try {
            sessionStorage.setItem(previousKey, JSON.stringify({
              ids: [next.hero, ...next.featured].map(({ id }) => id),
              wideOnlyFeaturedIndex,
            }));
          } catch { /* The visit still gets a random draw. */ }
        }
      } catch { /* Keep the fixed fallback if Sheets is temporarily unavailable. */ }
      finally {
        clearTimeout(timer);
        if (active) setSelection(next);
      }
    })();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, []);

  return <HomePage productSelection={selection} loadingProducts={selection === undefined} />;
}
