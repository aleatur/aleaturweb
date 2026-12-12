import { Heart } from "@phosphor-icons/react";
import { useSelection } from "./SelectionProvider.jsx";
import { productDisplayName } from "../data/product-names.js";

export function SaveButton({ product, compact = false }) {
  const { ids, toggle } = useSelection();
  const saved = ids.includes(product.id);
  const name = productDisplayName(product);
  return <button className={`save-product${compact ? " save-product-compact" : ""}`} type="button" aria-pressed={saved} aria-label={`${saved ? "Quitar" : "Guardar"} ${name} ${saved ? "de" : "en"} mi selección`} onClick={(event) => toggle(product.id, name, event.currentTarget)}>
    <Heart size={20} weight={saved ? "fill" : "regular"} aria-hidden="true" /><span className={compact ? "sr-only" : undefined}>{saved ? "Guardado" : "Guardar"}</span>
  </button>;
}
