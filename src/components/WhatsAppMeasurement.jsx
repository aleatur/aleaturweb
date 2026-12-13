import { useCallback, useEffect, useRef, useState } from "react";
import {
  allowsMeasurement, classifyTraffic, disableMeasurement, enabled, getEventSurface, preferenceKey, rememberTrafficSource, sendWhatsAppClick,
} from "../data/whatsapp-measurement.js";
import { storeOrigin } from "../site.js";

export function useWhatsAppMeasurement() {
  const available = enabled && window.location.origin === storeOrigin;
  const [allowed, setAllowed] = useState(() => available && allowsMeasurement(window));
  const decision = useRef(allowed);
  const [traffic] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return classifyTraffic(document.referrer, window.location.origin,
      ["gclid", "gbraid", "wbraid", "msclkid"].some((key) => q.has(key))
        || /^(?:cpc|ppc|paid|paid_search)$/i.test(q.get("utm_medium") ?? ""));
  });
  const applyPreference = useCallback((value) => {
    decision.current = value;
    if (!value) disableMeasurement(window);
    setAllowed(value);
  }, []);

  useEffect(() => {
    if (!available) return;
    // A product page can be a new document before the first WhatsApp click.
    // Keep only the coarse source in this tab. GA still loads on click.
    rememberTrafficSource(window, traffic, decision.current);
    function click(event) {
      if (!decision.current) return;
      const surface = getEventSurface(event);
      if (surface) sendWhatsAppClick(window, document, surface, traffic, decision.current);
    }
    function sync(event) {
      if (event.key !== preferenceKey && event.key !== null) return;
      applyPreference(allowsMeasurement(window));
    }
    document.addEventListener("click", click);
    window.addEventListener("storage", sync);
    return () => {
      document.removeEventListener("click", click);
      window.removeEventListener("storage", sync);
    };
  }, [applyPreference, available, traffic]);

  function choose(value) {
    try { window.localStorage.setItem(preferenceKey, value ? "yes" : "no"); } catch { /* Honor the choice for this visit. */ }
    applyPreference(value);
  }

  return available ? { allowed, choose } : null;
}
