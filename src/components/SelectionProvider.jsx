import { Heart, X } from "@phosphor-icons/react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { parseSelection, rememberSelection, restoreSelection, saveSelection, SELECTION_KEY } from "../data/selection.js";
import { products } from "../data/products.js";
import { createSelectionWhatsAppLinks } from "../site.js";

const SelectionContext = createContext({ ids: [], toggle: () => {}, persistent: true });
export const useSelection = () => useContext(SelectionContext);

export function SelectionProvider({ children }) {
  const [{ ids, persistent }, setSelection] = useState(() => restoreSelection(window));
  const [notice, setNotice] = useState(null);
  const noticeElement = useRef(null);
  const currentIds = useRef(ids);
  const undoButton = useRef(null);
  const returnFocus = useRef(null);
  useEffect(() => {
    rememberSelection(ids, persistent, window);
  }, [ids, persistent]);
  useEffect(() => {
    if (!notice?.savedId) return;
    const timer = window.setInterval(() => {
      if (!noticeElement.current?.matches(":hover, :focus-within")) {
        setNotice((current) => current === notice ? null : current);
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [notice]);
  const save = (next) => {
    currentIds.current = next;
    setSelection({ ids: next, persistent: saveSelection(next, window) });
  };
  useEffect(() => {
    const sync = (event) => {
      if (event.key === SELECTION_KEY || event.key === null) {
        const next = parseSelection(event.newValue);
        currentIds.current = next;
        setSelection((previous) => ({ ...previous, ids: next }));
      }
    };
    const dismissNotice = () => setNotice(null);
    window.addEventListener("storage", sync);
    window.addEventListener("popstate", dismissNotice);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("popstate", dismissNotice);
    };
  }, []);
  const restoreFocus = () => {
    const target = returnFocus.current?.isConnected ? returnFocus.current : document.querySelector("[data-selection-remove], .selection-empty a, .selection-continue") ?? document.getElementById("contenido");
    target?.focus();
  };
  const toggle = (id, name = id, trigger = document.activeElement) => {
    const removing = currentIds.current.includes(id);
    const row = trigger?.closest("[data-selection-item]");
    returnFocus.current = row?.nextElementSibling?.querySelector("[data-selection-remove]")
      ?? row?.previousElementSibling?.querySelector("[data-selection-remove]")
      ?? trigger;
    save(removing ? currentIds.current.filter((item) => item !== id) : [...currentIds.current, id]);
    setNotice(removing
      ? { name, text: "se quitó de tu selección.", undoId: id }
      : { name, text: "se guardó en tu selección.", savedId: id });
    if (removing && location.pathname === "/seleccion") requestAnimationFrame(() => undoButton.current?.focus());
  };
  const notifyNavigationBlocked = (trigger) => {
    returnFocus.current = trigger;
    setNotice({ text: "El navegador impidió abrir otra página. Podés consultar tu selección desde acá.", consultation: true });
    requestAnimationFrame(() => noticeElement.current?.querySelector("a")?.focus());
  };
  const consultationLinks = notice?.consultation ? createSelectionWhatsAppLinks(ids.map((id) => products.find((product) => product.id === id)).filter(Boolean)) : [];
  const noticeMessage = notice && <>{notice.name && <><span className="product-display-name">{notice.name}</span>{" "}</>}{notice.text}{!persistent && !notice.consultation && " El navegador no permite guardarlo para otra visita."}</>;
  return (
    <SelectionContext.Provider value={{ ids, toggle, persistent, notifyNavigationBlocked }}>
      {children}
      <p className="sr-only" role="status">{noticeMessage}</p>
      {notice && <div className="selection-notice" ref={noticeElement} key={notice.savedId ?? "notice"}>
        {notice.savedId && <span className="selection-notice-mark"><Heart size={18} weight="fill" aria-hidden="true" /></span>}
        <p className="selection-notice-message" aria-hidden="true">{noticeMessage}</p>
        <button className="selection-notice-close" type="button" aria-label="Cerrar aviso" onClick={() => {
          setNotice(null);
          requestAnimationFrame(restoreFocus);
        }}><X size={18} aria-hidden="true" /></button>
        {(notice.savedId || notice.undoId || consultationLinks.length > 0) && <div className="selection-notice-actions">
          {notice.savedId && <a className="text-link" href="/seleccion">Ver mi selección</a>}
          {consultationLinks.map((link, index) => <a className="button button-primary" href={link.url} data-whatsapp-surface="seleccion" target="_blank" rel="noreferrer" key={link.url}>{consultationLinks.length > 1 ? `Consultar grupo ${index + 1} (${link.count})` : "Consultar selección"}</a>)}
          {notice.undoId && <button className="text-button" ref={undoButton} type="button" onClick={() => {
            const recoveredId = notice.undoId;
            if (!currentIds.current.includes(recoveredId)) save([...currentIds.current, recoveredId]);
            setNotice({ text: "Producto recuperado." });
            requestAnimationFrame(() => {
              const recovered = document.querySelector(`#producto-${recoveredId} [data-selection-remove], #producto-${recoveredId} .save-product`);
              if (recovered) {
                returnFocus.current = recovered;
                recovered.focus();
              } else restoreFocus();
            });
          }}>Deshacer</button>}
        </div>}
      </div>}
    </SelectionContext.Provider>
  );
}
