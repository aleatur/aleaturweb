import assert from "node:assert/strict";
import test from "node:test";
import { readMaster, readHomeRotationColumns, writeMasterChanges } from "../server/admin/google.mjs";
import { applyProductChanges } from "../src/data/admin-content.js";

const headers = ["ID", "MARCA", "PRODUCTO", "CATEGORIA_WEB", "ML", "PÚBLICO", "FAMILIA", "REFERENCIA", "NOTAS", "CODIGO_MARCA",
  "CONCENTRACION", "PUBLICAR", "PORTADA", "IMAGEN", "CATEGORIA_TIENDA", "NOMBRE_WEB"];
const cell = (value) => ({ userEnteredValue: typeof value === "number" ? { numberValue: value } : { stringValue: value } });

test("unified Catálogo reads, changes and adds a single row; PORTADA stays next to PUBLICAR", async (t) => {
  const raw = [
    headers.map(cell),
    ["ALE-0001", "Armaf", "Nombre maestro", "Perfume", 100, "Unisex", "Amaderada", "", "", "ARM-001",
      "Eau de Parfum", "SÍ", "PRINCIPAL", "ALE-0001", "PERFUMES", "Nombre de tienda"].map(cell),
  ];
  const props = { title: "Catálogo", sheetId: 0, gridProperties: { rowCount: 2, columnCount: headers.length } };
  const reads = [], writes = [];
  const previousFetch = globalThis.fetch;
  const settings = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"];
  const previous = settings.map((key) => process.env[key]);
  settings.forEach((key, i) => { process.env[key] = `test-unified-${i}`; });
  t.after(() => {
    globalThis.fetch = previousFetch;
    settings.forEach((key, i) => { if (previous[i] === undefined) delete process.env[key]; else process.env[key] = previous[i]; });
  });
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "token", expires_in: 3600 });
    const ranges = url.searchParams.getAll("ranges");
    assert.ok(!ranges.some((q) => /Web!|'Web'!/.test(q)));
    if (url.pathname.endsWith("/values:batchGet")) {
      if (ranges[0].endsWith("!1:1")) return Response.json({ valueRanges: [{ values: [headers] }] });
      reads.push(...ranges);
      return Response.json({ valueRanges: [0, 11, 12].map((i) => ({ values: [raw.map((row) => row[i]?.userEnteredValue?.stringValue ?? "")] })) });
    }
    if (url.pathname.endsWith(":batchUpdate")) {
      for (const req of JSON.parse(options.body).requests) {
        writes.push(req);
        if (req.appendDimension?.dimension === "ROWS") props.gridProperties.rowCount++;
        if (!req.updateCells) continue;
        const { range, rows } = req.updateCells;
        assert.equal(range.sheetId, 0);
        (raw[range.startRowIndex] ??= [])[range.startColumnIndex] = rows[0].values[0];
      }
      return Response.json({});
    }
    return Response.json({ sheets: [{ properties: props, ...(ranges.length ? { data: [{ rowData: raw.map((values) => ({ values })) }] } : {}) }] });
  };
  const [before] = await readMaster();
  assert.equal(before.name, "Nombre maestro");
  assert.equal(before.masterName, "Nombre maestro");
  assert.equal(before.category, "PERFUMES");
  assert.equal(Object.hasOwn(before, "presentation"), false);
  assert.equal(before.concentration, "Eau de Parfum");
  assert.deepEqual(await readHomeRotationColumns(), [["ID", "ALE-0001"], ["PUBLICAR", "SÍ"], ["PORTADA", "PRINCIPAL"]]);
  assert.deepEqual(reads, ["'Catálogo'!A1:A", "'Catálogo'!L1:L", "'Catálogo'!M1:M"]);
  const hidden = { id: before.id, before, after: { ...before, publish: false } };
  await writeMasterChanges([hidden], { visibilityOnly: true });
  assert.deepEqual(writes.map(({ updateCells }) => updateCells.range.startColumnIndex), [11]);
  assert.equal(raw[1][12].userEnteredValue.stringValue, "PRINCIPAL");
  const replay = await writeMasterChanges([hidden], { visibilityOnly: true });
  assert.equal(replay.changedCells, 0);
  assert.equal(raw[1][15].userEnteredValue.stringValue, "Nombre de tienda");
  headers.pop();
  raw[0].pop();
  raw[1].pop();
  props.gridProperties.columnCount--;
  assert.deepEqual(await readHomeRotationColumns(), [["ID", "ALE-0001"], ["PUBLICAR", "NO"], ["PORTADA", "PRINCIPAL"]]);
  const [{ name, masterName }] = (await writeMasterChanges([{ id: before.id, before: { ...before, publish: false },
    after: { ...before, publish: false, name: "Nombre actualizado", priority: 15, presentation: "Ignored" } }])).products;
  assert.equal(name, "Nombre actualizado");
  assert.equal(masterName, name);
  assert.equal(raw[1][2].userEnteredValue.stringValue, name);
  assert.equal(raw[1][15], undefined);
  assert.equal(writes.some(({ updateCells }) => updateCells?.rows[0].values[0].userEnteredValue?.stringValue === "Ignored"), false);
  assert.equal(headers.length, 15);
  const fresh = { id: "ALE-0002", brand: "Nueva", name: "Nuevo perfume", masterName: "Nuevo perfume", masterCategory: "Perfume",
    publish: false, image: "", category: "PERFUMES", concentration: "Extrait de Parfum" };
  const result = await writeMasterChanges([{ id: fresh.id, before: null, after: fresh }]);
  assert.deepEqual(result.products.map((p) => p.id), ["ALE-0001", "ALE-0002"]);
  assert.equal(result.products[1].name, fresh.name);
  assert.equal(result.products[1].concentration, fresh.concentration);
  assert.equal(raw[2][11].userEnteredValue.stringValue, "NO");
  assert.equal(raw[2][12], undefined);
});

test("a release cannot reintroduce priority or presentation from an old published record or draft", () => {
  const before = { id: "ALE-0001", brand: "A", name: "A", publish: true, category: "PERFUMES", image: "ALE-0001", priority: 10, presentation: "4 × 25 ml" };
  const [live] = applyProductChanges([before], [{ id: before.id, before, after: { ...before, name: "Nuevo", priority: 40, presentation: "Other" } }]);
  assert.equal(live.name, "Nuevo");
  assert.equal(Object.hasOwn(live, "priority"), false);
  assert.equal(Object.hasOwn(live, "presentation"), false);
});
