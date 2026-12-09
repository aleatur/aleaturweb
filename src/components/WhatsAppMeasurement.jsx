import { useEffect, useRef, useState } from "react";
import {
  classifyTraffic, disableMeasurement, enabled, getEventSurface, getPreference, preferenceKey, sendWhatsAppClick,
} from "../data/whatsapp-measurement.js";
import { storeOrigin } from "../site.js";
import "./whatsapp-measurement.css";

export function WhatsAppMeasurement() {
  const [preference, setPreference] = useState(() => getPreference(window));
  const decision = useRef(preference);
  const [show, setShow] = useState(false);
  const [traffic] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return classifyTraffic(document.referrer, window.location.origin,
      ["gclid", "gbraid", "wbraid", "msclkid"].some((key) => q.has(key))
        || /^(?:cpc|ppc|paid|paid_search)$/i.test(q.get("utm_medium") ?? ""));
  });
  useEffect(() => {
    function click(event) {
      if (decision.current !== "yes") return;
      const surface = getEventSurface(event);
      if (surface) sendWhatsAppClick(window, document, surface, traffic, decision.current === "yes");
    }
    function sync(event) {
      if (event.key !== preferenceKey && event.key !== null) return;
      const value = getPreference(window);
      decision.current = value;
      setPreference(value);
      if (value !== "yes") disableMeasurement(window);
    }
    document.addEventListener("click", click);
    window.addEventListener("storage", sync);
    return () => {
      document.removeEventListener("click", click);
      window.removeEventListener("storage", sync);
    };
  }, [traffic]);

  function choose(value) {
    decision.current = value;
    if (value !== "yes") disableMeasurement(window);
    try { window.localStorage.setItem(preferenceKey, value); } catch { /* Honor the choice for this visit. */ }
    setPreference(value);
    setShow(false);
  }

  const showPrompt = preference === null || show;
  return (
    <section className={showPrompt ? "wa-measurement wa-measurement--prompt" : "wa-measurement"} id="preferencias-medicion" aria-label="Medición opcional">
      <div className="shell">
        {showPrompt ? (
          <>
            <p>Con tu permiso, usamos Google Analytics para contar clics a WhatsApp. No le enviamos el texto de tu consulta. <a href="/privacidad#catalogo-publico">Más sobre privacidad</a>.</p>
            <div className="wa-measurement-actions">
              <button className="button button-outline" type="button" onClick={() => choose("no")}>Rechazar medición</button>
              <button className="button button-outline" type="button" onClick={() => choose("yes")}>Aceptar medición</button>
            </div>
          </>
        ) : (
          <button className="text-button" type="button" onClick={() => setShow(true)}>Preferencias de medición</button>
        )}
      </div>
    </section>
  );
}

export function StoreMeasurement() {
  return enabled && window.location.origin === storeOrigin ? <WhatsAppMeasurement /> : null;
}
