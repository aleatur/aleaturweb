import { useEffect, useState } from "react";
import { HomePage } from "./HomePage.jsx";
import { pickHomeRotation } from "../data/home-rotation.js";
import { products } from "../data/products.js";

const previousKey = "aleatur.home.previous-products";

export function RotatingHomePage() {
  const [selection, setSelection] = useState(undefined);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1700);
    let active = true;
    (async () => {
      let next = null;
      let previous;
      try {
        const response = await fetch("/api/home-rotation", { credentials: "omit", signal: controller.signal });
        if (response.ok) {
          const { pools } = await response.json();
          try { previous = JSON.parse(sessionStorage.getItem(previousKey)); } catch { /* Storage is optional. */ }
          const previousIds = Array.isArray(previous) ? previous : previous?.ids;
          if (active) next = pickHomeRotation(pools, products, Array.isArray(previousIds) ? previousIds : []);
        }
        if (active && next) {
          const previousIndex = previous?.wideOnlyFeaturedIndex;
          const featuredCount = next.featured.length;
          const wideOnlyFeaturedIndex = Number.isInteger(previousIndex) && previousIndex >= 0 && previousIndex < featuredCount
            ? (previousIndex + 1) % featuredCount
            : Math.floor(Math.random() * featuredCount);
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
