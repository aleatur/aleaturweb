export const measurementId = "G-LLZN0X3WKB";
export const preferenceKey = "aleatur.whatsapp-measurement.v1";
export const enabled = /^G-[A-Z0-9]{5,16}$/.test(measurementId);
const validSurface = new Set(["ficha", "seleccion", "portada", "contacto", "catalogo", "coleccion"]);
const searchHosts = new Set([
  "google.com", "google.com.ar", "google.com.uy", "google.cl", "google.es", "bing.com", "duckduckgo.com",
]);
const socialHosts = new Set(["instagram.com", "facebook.com", "tiktok.com"]);
const originKey = "aleatur.whatsapp-traffic.v1";
const trafficValues = new Set(["buscador", "social", "referido", "directo_o_desconocido", "navegacion_interna", "campana"]);

export function allowsMeasurement(window) {
  try {
    return window.localStorage.getItem(preferenceKey) !== "no";
  } catch { return false; }
}

export function classifyTraffic(referrer, origin, hasAdMarker = false) {
  if (hasAdMarker) return "campana";
  if (!referrer) return "directo_o_desconocido";
  try {
    const url = new URL(referrer);
    if (url.origin === origin) return "navegacion_interna";
    const host = url.hostname.replace(/^www\./, "");
    const matches = (hosts) => [...hosts].some((key) => host === key || host.endsWith(`.${key}`));
    return matches(searchHosts) ? "buscador" : matches(socialHosts) ? "social" : "referido";
  } catch { return "directo_o_desconocido"; }
}

export function rememberTrafficSource(window, traffic, allowed) {
  if (!allowed || !trafficValues.has(traffic)) return "directo_o_desconocido";
  try {
    const stored = window.sessionStorage.getItem(originKey);
    if ((traffic === "navegacion_interna" || traffic === "directo_o_desconocido") && trafficValues.has(stored)) return stored;
    window.sessionStorage.setItem(originKey, traffic);
  } catch { /* Measurement does not require browser storage. */ }
  return traffic;
}

export function disableMeasurement(window) {
  if (enabled) window[`ga-disable-${measurementId}`] = true;
  try { window.sessionStorage.removeItem(originKey); } catch { /* Optional storage. */ }
}

export function getEventSurface(event) {
  if (event.button !== 0 || event.defaultPrevented) return null;
  const link = event.target?.closest?.("a[data-whatsapp-surface][href]");
  if (!link) return null;
  const surface = link.dataset.whatsappSurface;
  if (!validSurface.has(surface)) return null;
  try { return new URL(link.href).origin === "https://wa.me" ? surface : null; }
  catch { return null; }
}

export function eventParameters(origin, surface, traffic) {
  // Always use controlled constants: never forward document.URL, title, referrer, link or searches.
  return {
    source_surface: validSurface.has(surface) ? surface : "desconocida",
    traffic_group: trafficValues.has(traffic) ? traffic : "directo_o_desconocido",
    page_location: `${origin}/`,
    page_referrer: `${origin}/`,
    page_title: "Aleatur Perfumes",
    ignore_referrer: true,
  };
}

export function sendWhatsAppClick(window, document, surface, traffic, allowed, streamId = measurementId) {
  if (!allowed || !/^G-[A-Z0-9]{5,16}$/.test(streamId) || !validSurface.has(surface)) return false;
  const disableKey = `ga-disable-${streamId}`;
  window[disableKey] = false;
  const first = !document.getElementById("aleatur-ga4");
  const queue = window.dataLayer ??= [];
  const tag = function () { queue.push(arguments); };
  const grouped = rememberTrafficSource(window, traffic, allowed);
  const parameters = eventParameters(window.location.origin, surface, grouped);
  if (first) {
    tag("set", {
      send_page_view: false, page_location: parameters.page_location,
      page_referrer: parameters.page_referrer, page_title: parameters.page_title,
      ignore_referrer: true, allow_google_signals: false, allow_ad_personalization_signals: false,
    });
    tag("consent", "default", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    tag("js", new Date());
    tag("config", streamId, {
      page_location: parameters.page_location,
      page_referrer: parameters.page_referrer,
      page_title: parameters.page_title,
      ignore_referrer: true,
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    const script = document.createElement("script");
    script.id = "aleatur-ga4";
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.src = `https://www.googletagmanager.com/gtag/js?id=${streamId}`;
    document.head.append(script);
  }
  tag("event", "whatsapp_click", { ...parameters, send_to: streamId });
  return true;
}
