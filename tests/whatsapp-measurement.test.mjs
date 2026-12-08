import assert from "node:assert/strict";
import test from "node:test";
import { classifyTraffic, getEventSurface, eventParameters, sendWhatsAppClick } from "../src/data/whatsapp-measurement.js";

const origin = "https://www.aleaturperfumes.com.ar";
const id = "G-TEST12345";
function fixture() {
  const scripts = [];
  const values = new Map();
  const document = { head: { append(node) { scripts.push(node); } },
    createElement: () => ({}), getElementById: (id) => scripts.find((item) => item.id === id) };
  const window = { location: { origin }, sessionStorage: {
    getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  } };
  return { window, document, scripts };
}
test("unconfigured or non-consenting visitors do not initialize Google Analytics", () => {
  const { window, document, scripts } = fixture();
  assert.equal(sendWhatsAppClick(window, document, "ficha", "buscador", true, ""), false);
  assert.equal(sendWhatsAppClick(window, document, "ficha", "buscador", false, id), false);
  assert.equal(window.dataLayer, undefined);
  assert.deepEqual(scripts, []);
});
test("valid consent schedules one event per click, without automatic page views", () => {
  const { window, document, scripts } = fixture();
  sendWhatsAppClick(window, document, "ficha", "buscador", true, id);
  sendWhatsAppClick(window, document, "seleccion", "navegacion_interna", true, id);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].referrerPolicy, "no-referrer");
  const list = window.dataLayer.map((entry) => Array.from(entry));
  assert.equal(list[0][0], "set");
  assert.equal(list[0][1].send_page_view, false);
  assert.equal(list[0][1].page_location, origin + "/");
  const events = list.filter(([kind]) => kind === "event");
  assert.equal(events.length, 2);
  assert.deepEqual(events.map(([, name, { source_surface, traffic_group }]) => [name, source_surface, traffic_group]), [
    ["whatsapp_click", "ficha", "buscador"], ["whatsapp_click", "seleccion", "buscador"],
  ]);
  assert.equal(list.find(([kind]) => kind === "config")[2].send_page_view, false);
  assert.equal(sendWhatsAppClick(window, document, "ficha", "buscador", false, id), false);
  assert.equal(window.dataLayer.length, list.length);
});
test("analytics receives only stable values and never the WhatsApp URL", () => {
  const realistic = "https://wa.me/5491112341234?text=Consulta%20privada";
  function click(surface, href = realistic, defaultPrevented = false) {
    return { button: 0, defaultPrevented, target: { closest: () => ({ href, dataset: { whatsappSurface: surface } }) } };
  }
  assert.equal(getEventSurface(click("ficha")), "ficha");
  assert.equal(getEventSurface(click("ficha", "https://wa.me.example.com/a")), null);
  assert.equal(getEventSurface(click("ficha", realistic, true)), null);
  assert.equal(getEventSurface(click("dato-no-previsto")), null);
  const params = eventParameters(origin, "ficha", "buscador");
  assert.deepEqual(params, { source_surface: "ficha", traffic_group: "buscador", page_location: origin + "/",
    page_referrer: origin + "/", page_title: "Aleatur Perfumes", ignore_referrer: true });
  assert.doesNotMatch(JSON.stringify(params), /wa\.me|Consulta|5491112341234/);
});
test("only coarse external referrer types are classified", () => {
  assert.equal(classifyTraffic("https://www.google.com.ar/search?q=texto", origin), "buscador");
  assert.equal(classifyTraffic("https://www.google.com.ar/search?q=texto", origin, true), "campana");
  assert.equal(classifyTraffic("https://l.instagram.com/redirect?value=x", origin), "social");
  assert.equal(classifyTraffic(origin + "/catalogo?q=texto", origin), "navegacion_interna");
  assert.equal(classifyTraffic("", origin), "directo_o_desconocido");
});
