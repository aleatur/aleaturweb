import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { archivePhoto, getGoogleResources, getPhotoMetadata, googleApiUrl, listPhotos, readEditorial, readHomeStockColumns, readMaster, readPhoto, startUpload, writeMasterChanges, GOOGLE_RESOURCES } from "../server/admin/google.mjs";
import { homeRotation } from "../api/home-rotation.js";

const valueCell = (value) => ({ userEnteredValue: typeof value === "number" ? { numberValue: value } : { stringValue: value } });
const columns = {
  web: ["ID", "MARCA", "PRODUCTO", "PUBLICAR", "PRIORIDAD_WEB", "IMAGEN", "CATEGORIA_WEB"],
  master: ["ID", "MARCA", "PRODUCTO", "CATEGORIA_WEB", "ML", "PÚBLICO", "FAMILIA", "REFERENCIA", "NOTAS", "CODIGO_MARCA", "CONCENTRACION", "PRESENTACION"],
};

function fixture() {
  return {
    sheets: [
      {
        properties: { title: "Web", sheetId: 12, gridProperties: { rowCount: 2, columnCount: 7 } },
        data: [{ rowData: [
          { values: columns.web.map(valueCell) },
          { values: [valueCell("ALE-0001"), { userEnteredValue: { formulaValue: "=VLOOKUP(A2;'Catálogo'!A:C;2;FALSE)" }, effectiveValue: { stringValue: "BRAND" } }, valueCell("Visible name"), valueCell("SÍ"), valueCell(10), valueCell("ALE-0001"), valueCell("PERFUMES")] },
        ] }],
      },
      {
        properties: { title: "Catálogo", sheetId: 0, gridProperties: { rowCount: 3, columnCount: 12 } },
        data: [{ rowData: [
          { values: columns.master.map(valueCell) },
          { values: ["ALE-0001", "BRAND", "Master name", "Perfume", 100, "Mujer", "Floral", "Reference", "Rose", "B-1", "EDP", "Bottle"].map(valueCell) },
          { values: ["ALE-0002", "SECOND", "Unpublished master", "Perfume"].map(valueCell) },
        ] }],
      },
    ],
  };
}

function installGoogleMock(t, extra = () => undefined) {
  const book = fixture();
  const requests = [];
  const tokenRequests = [];
  const previous = globalThis.fetch;
  const old = Object.fromEntries(["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"].map((key) => [key, process.env[key]]));
  process.env.GOOGLE_CLIENT_ID = "client";
  process.env.GOOGLE_CLIENT_SECRET = "secret";
  process.env.GOOGLE_REFRESH_TOKEN = t.name;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    assert.equal(options.redirect, "error");
    if (url.hostname === "oauth2.googleapis.com") {
      tokenRequests.push(options.signal);
      return Response.json({ access_token: "private-token", expires_in: 3600 });
    }
    assert.equal(options.headers.Authorization, "Bearer private-token");
    const custom = await extra(url, options);
    if (custom) return custom;
    if (url.hostname !== "sheets.googleapis.com") throw new Error("Unexpected Google endpoint " + url);
    if (url.pathname.endsWith(":batchUpdate")) {
      const batch = JSON.parse(options.body).requests;
      requests.push(...batch);
      for (const request of batch) {
        if (request.updateCells) {
          const update = request.updateCells, sheet = book.sheets.find((item) => item.properties.sheetId === update.range.sheetId);
          const rows = sheet.data[0].rowData;
          rows[update.range.startRowIndex] ??= { values: [] };
          rows[update.range.startRowIndex].values[update.range.startColumnIndex] = update.rows[0].values[0];
        }
        if (request.appendDimension) {
          const s = book.sheets.find((item) => item.properties.sheetId === request.appendDimension.sheetId).properties.gridProperties;
          s[request.appendDimension.dimension === "ROWS" ? "rowCount" : "columnCount"] += request.appendDimension.length;
        }
      }
      // Sheets recalculates the existing lookup after a brand update.
      const masterBrand = book.sheets[1].data[0].rowData[1].values[1].userEnteredValue;
      const firstWebBrand = book.sheets[0].data[0].rowData[1].values[1];
      if (firstWebBrand.userEnteredValue?.formulaValue) firstWebBrand.effectiveValue = structuredClone(masterBrand);
      return Response.json({ replies: batch.map(() => ({})) });
    }
    if (url.searchParams.has("ranges")) return Response.json(book);
    return Response.json({ sheets: book.sheets.map(({ properties }) => ({ properties })) });
  };
  t.after(() => {
    globalThis.fetch = previous;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  return { book, requests, tokenRequests };
}

test("Google master joins visible values and complete private records without conflating names", async (t) => {
  installGoogleMock(t);
  const products = await readMaster();
  assert.equal(products.length, 2);
  assert.deepEqual(products.map((p) => [p.id, p.name, p.masterName, p.publish, p.category]), [
    ["ALE-0001", "Visible name", "Master name", true, "PERFUMES"],
    ["ALE-0002", "Unpublished master", "Unpublished master", false, ""],
  ]);
  assert.equal(products[0].notes, "Rose");
  assert.equal(products[0].olfactoryFamily, "Floral");
});

test("Editorial reads the original Catálogo fields by ID without writing or passing private columns", async (t) => {
  const { book, requests } = installGoogleMock(t);
  const rows = await readEditorial();
  assert.deepEqual(rows[0], { id: "ALE-0001", masterCategory: "Perfume", storeCategory: "", volume: "100", audience: "Mujer", olfactoryFamily: "Floral", olfactoryReference: "Reference", notes: "Rose", concentration: "EDP" });
  assert.equal(rows[1].notes, "");
  book.sheets[1].data[0].rowData[0].values[4] = valueCell("Otro encabezado");
  await assert.rejects(readEditorial(), (error) => error.status === 409 && error.message.includes("ML"));
  assert.equal(requests.length, 0);
});

test("Master patch preserves lookup formulas, unrelated changes and literal leading equals", async (t) => {
  const { book, requests } = installGoogleMock(t);
  const [before] = await readMaster();
  book.sheets[1].data[0].rowData[1].values[8] = valueCell("Changed directly in Sheets");
  const result = await writeMasterChanges([{ id: before.id, before, after: { ...before, brand: "Updated Brand", name: "=literal product" } }]);
  assert.equal(result.products[0].brand, "Updated Brand");
  assert.equal(result.products[0].name, "=literal product");
  assert.equal(result.products[0].notes, "Changed directly in Sheets");
  assert.equal(result.products[0].masterName, "Master name");
  assert.equal(requests.length, 2);
  assert.ok(book.sheets[0].data[0].rowData[1].values[1].userEnteredValue.formulaValue);
  assert.equal(requests.find((r) => r.updateCells?.range.sheetId === 12).updateCells.rows[0].values[0].userEnteredValue.stringValue, "=literal product");
});

test("A conflicting field aborts the complete batch and an already-applied patch is idempotent", async (t) => {
  const { book, requests } = installGoogleMock(t);
  const [before] = await readMaster();
  book.sheets[0].data[0].rowData[1].values[2] = valueCell("Other editor");
  await assert.rejects(writeMasterChanges([{ id: before.id, before, after: { ...before, name: "My edit", publish: false } }]), (error) => error.status === 409 && error.details.field === "name");
  assert.equal(requests.length, 0);
  const live = (await readMaster())[0];
  const patch = { id: live.id, before: live, after: { ...live, name: "My edit" } };
  await writeMasterChanges([patch]);
  const count = requests.length;
  const retry = await writeMasterChanges([patch]);
  assert.equal(requests.length, count);
  assert.equal(retry.changedCells, 0);
});

test("A live dropdown restriction prevents an incompatible edit before writing", async (t) => {
  const { book, requests } = installGoogleMock(t);
  const before = (await readMaster())[0];
  book.sheets[0].data[0].rowData[1].values[6].dataValidation = { strict: true, condition: { type: "ONE_OF_LIST", values: [{ userEnteredValue: "PERFUMES" }] } };
  await assert.rejects(writeMasterChanges([{ id: before.id, before, after: { ...before, category: "BODY_MISTS" } }]), (error) => error.status === 409);
  assert.equal(requests.length, 0);
});

test("The publication enters its write phase only after successful preflight", async (t) => {
  const { book, requests } = installGoogleMock(t);
  const [before] = await readMaster();
  let called = 0;
  const beforeWrite = async () => {
    assert.equal(requests.length, 0);
    called++;
  };
  const patch = { id: before.id, before, after: { ...before, name: "Approved name" } };
  book.sheets[0].data[0].rowData[1].values[2] = valueCell("Concurrent name");
  await assert.rejects(writeMasterChanges([patch], { beforeWrite }), (error) => error.status === 409);
  assert.equal(called, 0);
  assert.equal(requests.length, 0);
  book.sheets[0].data[0].rowData[1].values[2] = valueCell(before.name);
  await writeMasterChanges([patch], { beforeWrite });
  assert.equal(called, 1);
  const count = requests.length;
  await writeMasterChanges([patch], { beforeWrite: () => { throw new Error("A replay must not enter the write phase"); } });
  await writeMasterChanges([], { beforeWrite: () => { throw new Error("An empty change must not enter the write phase"); } });
  assert.equal(requests.length, count);
});

test("A failed durable pre-write confirmation prevents the Google batch", async (t) => {
  const { requests } = installGoogleMock(t);
  const [before] = await readMaster();
  await assert.rejects(writeMasterChanges([{ id: before.id, before, after: { ...before, name: "Approved name" } }], {
    beforeWrite: () => { throw new Error("Publication store unavailable"); },
  }), /Publication store unavailable/);
  assert.equal(requests.length, 0);
});

test("A master-only item gains its own Web row while append preserves peer metadata", async (t) => {
  const { requests } = installGoogleMock(t);
  const before = (await readMaster())[1];
  const result = await writeMasterChanges([{ id: before.id, before, after: { ...before, category: "PERFUMES", image: before.id, publish: true } }]);
  assert.equal(result.products[1].publish, true);
  assert.equal(result.products[1].category, "PERFUMES");
  assert.ok(requests.some((r) => r.appendDimension?.dimension === "ROWS"));
  assert.ok(requests.some((r) => r.copyPaste?.pasteType === "PASTE_FORMAT"));
  assert.ok(requests.some((r) => r.copyPaste?.pasteType === "PASTE_DATA_VALIDATION"));
  const brandFormula = requests.find((r) => r.updateCells?.rows[0].values[0].userEnteredValue?.formulaValue)?.updateCells.rows[0].values[0].userEnteredValue.formulaValue;
  assert.ok(brandFormula.includes("$A:$C"));
  assert.ok(requests.some((r) => r.setDataValidation?.rule.condition.values[0].userEnteredValue.includes("$A$2:$A")));
});

test("New products create both rows and optional columns without replacing existing headers", async (t) => {
  const { requests } = installGoogleMock(t);
  const result = await writeMasterChanges([{ id: "ALE-0999", before: null, after: { id: "ALE-0999", brand: "New brand", name: "New name", category: "PERFUMES", publish: false, priority: null, image: "", description: "Description" } }]);
  const product = result.products.find((item) => item.id === "ALE-0999");
  assert.equal(product.name, "New name");
  assert.equal(product.masterName, "New name");
  assert.equal(product.description, "Description");
  assert.equal(requests.filter((r) => r.updateCells?.range.startRowIndex === 0).length, 1);
  assert.ok(requests.some((r) => r.appendDimension?.dimension === "COLUMNS"));
});

function mockPhoto(overrides = {}) {
  return { id: "drive_file_0001", name: "ALE-0001 - Photo.png", mimeType: "image/png", size: "4", sha256Checksum: createHash("sha256").update("data").digest("hex"), parents: [GOOGLE_RESOURCES.pendingFolderId], ...overrides };
}

test("Google destinations are restricted to the approved APIs and upload sessions to Drive uploads", () => {
  const sheet = "https://sheets.googleapis.com/v4/spreadsheets/fixture";
  const drive = "https://www.googleapis.com/drive/v3/files";
  const upload = "https://www.googleapis.com/upload/drive/v3/files?upload_id=opaque";
  for (const url of [sheet, drive, upload]) assert.equal(googleApiUrl(url), url);
  assert.equal(googleApiUrl(upload, true), upload);
  for (const url of [null, "not a URL", "https://example.invalid/", "https://www.googleapis.com/other/", "http://www.googleapis.com/drive/v3/files"]) {
    assert.throws(() => googleApiUrl(url), { code: "GOOGLE_INVALID_DESTINATION" });
  }
  assert.throws(() => googleApiUrl(drive, true), { code: "GOOGLE_INVALID_DESTINATION" });
});

test("Photo operations reject files outside the allowed library and check the downloaded bytes", async (t) => {
  let outside = true, broken = false;
  installGoogleMock(t, (url) => {
    if (url.searchParams.get("alt") === "media") return new Response(broken ? "oops" : "data");
    return Response.json(mockPhoto({ parents: outside ? ["unrelated_folder"] : [GOOGLE_RESOURCES.pendingFolderId] }));
  });
  await assert.rejects(getPhotoMetadata("drive_file_0001"), (error) => error.code === "PHOTO_OUTSIDE_LIBRARY");
  outside = false;
  const photo = await readPhoto("drive_file_0001");
  assert.equal(photo.bytes.toString(), "data");
  broken = true;
  await assert.rejects(readPhoto("drive_file_0001"), (error) => error.status === 409);
});

test("photo reads validate the ID before authentication and keep the Drive destination on retry", async (t) => {
  const calls = [];
  const { tokenRequests } = installGoogleMock(t, (url) => {
    assert.equal(url.origin, "https://www.googleapis.com");
    assert.equal(url.pathname, "/drive/v3/files/drive_file_0001");
    calls.push(url.href);
    if (calls.length === 1) return new Response(null, { status: 401 });
    return url.searchParams.get("alt") === "media" ? new Response("data") : Response.json(mockPhoto());
  });
  await assert.rejects(readPhoto("invalid id"), { code: "INVALID_INPUT" });
  assert.equal(tokenRequests.length, 0);
  assert.equal(calls.length, 0);

  const photo = await readPhoto("drive_file_0001");
  assert.equal(photo.bytes.toString(), "data");
  assert.equal(tokenRequests.length, 2);
  assert.equal(calls.length, 3);
  assert.equal(calls[0], calls[1]);
  assert.ok(new URL(calls[0]).searchParams.has("fields"));
  assert.equal(new URL(calls[2]).searchParams.get("alt"), "media");
});

test("Resumable upload returns only the scoped session and reserves a stable file ID", async (t) => {
  const calls = [];
  installGoogleMock(t, (url, options) => {
    calls.push([url, options]);
    if (url.pathname.endsWith("generateIds")) return Response.json({ ids: ["drive_file_0001"] });
    return new Response("", { status: 200, headers: { Location: "https://www.googleapis.com/upload/drive/v3/files?upload_id=opaque" } });
  });
  const result = await startUpload({ id: "ALE-0001", name: "ALE 0001 - Photo.png", mimeType: "image/png", bytes: 4 });
  assert.equal(result.fileId, "drive_file_0001");
  assert.equal(result.name, "ALE-0001 - Photo.png");
  assert.ok(!JSON.stringify(result).includes("private-token"));
  const payload = JSON.parse(calls[1][1].body);
  assert.deepEqual(payload.parents, [GOOGLE_RESOURCES.pendingFolderId]);
  assert.deepEqual(payload.appProperties, { aleaturId: "ALE-0001" });
});

test("Archive operation retains the same file and is idempotent after verification", async (t) => {
  let inArchive = false, moved = 0;
  installGoogleMock(t, (url, options) => {
    if (options.method === "PATCH") {
      assert.equal(url.searchParams.get("addParents"), GOOGLE_RESOURCES.photosFolderId);
      assert.equal(url.searchParams.get("removeParents"), GOOGLE_RESOURCES.pendingFolderId);
      assert.equal(options.body, "{}");
      inArchive = true;
      moved++;
    }
    return Response.json(mockPhoto({ parents: [inArchive ? GOOGLE_RESOURCES.photosFolderId : GOOGLE_RESOURCES.pendingFolderId] }));
  });
  assert.equal((await archivePhoto("drive_file_0001")).id, "drive_file_0001");
  await archivePhoto("drive_file_0001");
  assert.equal(moved, 1);
});

test("Library listing follows pagination and identifies codes from names and application metadata", async (t) => {
  installGoogleMock(t, (url) => {
    const pending = url.searchParams.get("q").includes(GOOGLE_RESOURCES.pendingFolderId);
    if (pending) return Response.json({ files: [mockPhoto({ appProperties: { aleaturId: "ALE-0002" } })] });
    if (!url.searchParams.has("pageToken")) return Response.json({ files: [mockPhoto()], nextPageToken: "page2" });
    return Response.json({ files: [mockPhoto({ id: "drive_file_0003", name: "ALE 0003 - Old photo.jpg" })] });
  });
  const photos = await listPhotos();
  assert.deepEqual(photos.map((item) => item.productId), ["ALE-0001", "ALE-0003", "ALE-0002"]);
});

test("A preview fails closed until spreadsheet and both folders are isolated", async (t) => {
  installGoogleMock(t);
  const keys = ["VERCEL_ENV", "GOOGLE_SPREADSHEET_ID", "GOOGLE_PHOTOS_FOLDER_ID", "GOOGLE_PENDING_FOLDER_ID"];
  const old = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.VERCEL_ENV = "preview";
  delete process.env.GOOGLE_SPREADSHEET_ID;
  delete process.env.GOOGLE_PHOTOS_FOLDER_ID;
  delete process.env.GOOGLE_PENDING_FOLDER_ID;
  await assert.rejects(readMaster(), (error) => error.code === "GOOGLE_PREVIEW_NOT_ISOLATED");
  process.env.GOOGLE_SPREADSHEET_ID = "test_spreadsheet";
  process.env.GOOGLE_PHOTOS_FOLDER_ID = GOOGLE_RESOURCES.pendingFolderId;
  process.env.GOOGLE_PENDING_FOLDER_ID = GOOGLE_RESOURCES.photosFolderId;
  await assert.rejects(readMaster(), (error) => error.code === "GOOGLE_PREVIEW_NOT_ISOLATED");
  process.env.GOOGLE_SPREADSHEET_ID = "test_spreadsheet";
  process.env.GOOGLE_PHOTOS_FOLDER_ID = "test_photos_folder";
  process.env.GOOGLE_PENDING_FOLDER_ID = "test_pending_folder";
  assert.deepEqual(getGoogleResources(), { spreadsheetId: "test_spreadsheet", photosFolderId: "test_photos_folder", pendingFolderId: "test_pending_folder" });
  assert.equal((await readMaster()).length, 2);
});

test("Homepage reads the Buenos Aires stock period and recovers independently of editorial rotation", async (t) => {
  const keys = ["VERCEL_ENV", "GOOGLE_MOVEMENTS_SPREADSHEET_ID"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  const workbook = "movements_fixture_id";
  process.env.VERCEL_ENV = "production";
  process.env.GOOGLE_MOVEMENTS_SPREADSHEET_ID = workbook;
  const ids = ["ALE-0001", "ALE-0002", "ALE-0003", "ALE-0004", "ALE-0005", "ALE-0006"];
  const snapshot = [...ids, "ALE-0552"].map((id) => ({ id, publish: true }));
  const warnings = t.mock.method(console, "warn", () => {});
  const ranges = [];
  let state = "STOCK";
  let fail = false;
  let timeout = false;
  let malformedEditorial = false;
  let opening = null;
  const columnsResponse = (...columns) => Response.json({ valueRanges: columns.map((column) => ({ values: [column] })) });
  const { tokenRequests } = installGoogleMock(t, (url, options) => {
    assert.equal(options.method, undefined);
    const requestedRanges = url.searchParams.getAll("ranges");
    if (url.pathname.includes(workbook)) {
      assert.equal(url.searchParams.get("majorDimension"), "COLUMNS");
      ranges.push(url.searchParams.getAll("ranges"));
      if (timeout) throw new DOMException("Timed out", "TimeoutError");
      if (fail) return new Response(null, { status: 403 });
      if (opening && requestedRanges[0]?.includes("Ene-Feb 2027")) {
        const cols = opening.current ? [["CÓDIGO", "ALE-0001"], ["ESTADO", "STOCK"]] : [["CÓDIGO"], ["ESTADO"]];
        return columnsResponse(...cols, ...(requestedRanges.length > 2 ? [opening.marker ? ["ALEATUR_CIERRE_V1 2027-01-01"] : []] : []));
      }
      return columnsResponse(["CÓDIGO", "ALE-0552", "ALE-9999"], ["ESTADO", state, "STOCK"]);
    }
    if (requestedRanges.length && requestedRanges.every((range) => /!\D*1:\D*1$/.test(range))) {
      return columnsResponse(...requestedRanges.map((range) => range.includes("Catálogo")
        ? ["ID", "MARCA", "PRODUCTO", "CATEGORIA_WEB"]
        : ["ID", "MARCA", "PRODUCTO", "PUBLICAR", "PRIORIDAD_WEB", "IMAGEN", "", "", "CATEGORIA_WEB", "PORTADA"]));
    }
    assert.equal(url.searchParams.get("majorDimension"), "COLUMNS");
    assert.deepEqual(requestedRanges.map((range) => range.replaceAll("'", "")), ["Web!A1:A", "Web!D1:D", "Web!J1:J"]);
    return columnsResponse(["ID", ...ids, "ALE-0552"], ["PUBLICAR", ...ids.map(() => "SÍ"), "SÍ"], [
      malformedEditorial ? "OTRA COLUMNA" : "PORTADA", "Principal", "DEST-1", "DEST-2", "DEST-3", "DEST-4", "DEST-5",
    ]);
  });

  const requestRotation = async () => {
    const headers = {};
    const response = {
      setHeader(name, value) { headers[name] = value; },
      status(code) { assert.equal(code, 200); return this; },
      json(body) { return body; },
    };
    return { body: await homeRotation({ method: "GET" }, response, snapshot), headers };
  };
  const stocked = await requestRotation();
  assert.equal(tokenRequests.length, 1, "a cold homepage shares one Google token across both sheets");
  assert.deepEqual(stocked.body, { pools: ids.map((id) => [id]), stockIds: ["ALE-0552"], eligibleIds: [...ids, "ALE-0552"] });
  assert.match(stocked.headers["Vercel-CDN-Cache-Control"], /s-maxage=120/);
  state = "VENDIDO";
  assert.deepEqual((await requestRotation()).body.stockIds, []);
  assert.equal(tokenRequests.length, 1, "a warm homepage reuses the token");
  assert.equal(warnings.mock.callCount(), 0);
  timeout = true;
  const delayed = await requestRotation();
  assert.deepEqual(delayed.body, { ...stocked.body, stockIds: [] });
  assert.match(delayed.headers["Vercel-CDN-Cache-Control"], /s-maxage=15$/);
  assert.deepEqual(warnings.mock.calls.at(-1).arguments, ["Homepage stock read failed", "TimeoutError"]);
  timeout = false;
  fail = true;
  const degraded = await requestRotation();
  assert.deepEqual(degraded.body, { pools: stocked.body.pools, stockIds: [], eligibleIds: stocked.body.eligibleIds });
  assert.match(degraded.headers["Vercel-CDN-Cache-Control"], /s-maxage=15$/);
  assert.deepEqual(warnings.mock.calls.at(-1).arguments, ["Homepage stock read failed", "GOOGLE_HTTP_403"]);
  malformedEditorial = true;
  assert.deepEqual((await requestRotation()).body, { pools: null, stockIds: [], eligibleIds: stocked.body.eligibleIds });
  fail = false;
  await readHomeStockColumns(new Date("2027-01-01T02:59:59Z"));
  await readHomeStockColumns(new Date("2027-01-01T03:00:00Z"));
  assert.deepEqual(ranges.slice(-2), [
    ["'Nov-Dic 2026'!B2:B", "'Nov-Dic 2026'!I2:I"],
    ["'Ene-Feb 2027'!B2:B", "'Ene-Feb 2027'!I2:I", "'Ene-Feb 2027'!S1"],
  ]);
  opening = { current: false, marker: false };
  const midnight = new Date("2027-01-01T03:00:00Z");
  assert.equal((await readHomeStockColumns(midnight))[0][1], "ALE-0552", "bridges the empty new tab before closing");
  assert.deepEqual(ranges.at(-1), ["'Nov-Dic 2026'!B2:B", "'Nov-Dic 2026'!I2:I"]);
  opening.marker = true;
  assert.deepEqual(await readHomeStockColumns(midnight), [["CÓDIGO"], ["ESTADO"]], "completed period with zero stock stays empty");
  opening.marker = false;
  assert.deepEqual(await readHomeStockColumns(new Date("2027-01-01T06:00:00Z")), [["CÓDIGO"], ["ESTADO"]], "do not use stale inventory after the bridge");
  opening.current = true;
  assert.equal((await readHomeStockColumns(midnight))[0][1], "ALE-0001", "already entered current stock wins before completion");
  assert.equal(ranges.at(-1).length, 3, "no previous-period request when current stock is present");
  const stockReads = ranges.length;
  process.env.VERCEL_ENV = "preview";
  assert.equal(await readHomeStockColumns(), null);
  assert.equal(ranges.length, stockReads);
});

test("visibility publication changes only PUBLICAR, verifies the result and can replay after a lost reply", async (t) => {
  const { book, requests } = installGoogleMock(t);
  const [before] = await readMaster();
  const patch = { id: before.id, before, after: { ...before, publish: false } };
  await assert.rejects(writeMasterChanges([{ ...patch, after: { ...patch.after, name: "Out of scope" } }], { visibilityOnly: true }), { status: 409 });
  assert.equal(requests.length, 0);
  await writeMasterChanges([patch], { visibilityOnly: true });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].updateCells.range.sheetId, 12);
  assert.equal(requests[0].updateCells.range.startColumnIndex, 3);
  await writeMasterChanges([patch], { visibilityOnly: true });
  assert.equal(requests.length, 1);
  // No-op reconciliation must still catch a directly edited visibility value.
  await assert.rejects(writeMasterChanges([{ ...patch, after: before }], { visibilityOnly: true }), { status: 409 });
  assert.equal(book.sheets[0].data[0].rowData[1].values[3].userEnteredValue.stringValue, "NO");
});
