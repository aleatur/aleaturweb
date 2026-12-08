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
      try {
        const response = await fetch("/api/home-rotation", { credentials: "omit", signal: controller.signal });
        if (response.ok) {
          const { pools } = await response.json();
          let previous;
          try { previous = JSON.parse(sessionStorage.getItem(previousKey)); } catch { /* Storage is optional. */ }
          if (active) next = pickHomeRotation(pools, products, Array.isArray(previous) ? previous : []);
        }
        if (active && next) {
          try {
            sessionStorage.setItem(previousKey, JSON.stringify([next.hero, ...next.featured].map(({ id }) => id)));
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
