import { createHash } from "node:crypto";
import { catalogColor, optionalFields } from "../../src/data/catalog-fields.js";
import { editorialHeaders } from "./editorial.mjs";
import { parsePhotoMigration } from "./photo-migration.mjs";

const defaultResources = Object.freeze({
  spreadsheetId: "1BqvenwK6pcb6ya6ErmVGtsfZ34_VF9lNc36yblxHcgw",
  photosFolderId: "1pF9FATKoNkFEkUJjxItyo9ZvFK6s5_Xt",
  pendingFolderId: "1RWMMOsbjVNjuP5veZvMJa5drkXJtgDDH",
});

const resourceEnvironment = { spreadsheetId: "GOOGLE_SPREADSHEET_ID", photosFolderId: "GOOGLE_PHOTOS_FOLDER_ID", pendingFolderId: "GOOGLE_PENDING_FOLDER_ID" };
export const GOOGLE_RESOURCES = defaultResources;

export function getGoogleResources() {
  return resources();
}

function resources() {
  const resolved = Object.fromEntries(Object.entries(defaultResources).map(([key, value]) => [key, process.env[resourceEnvironment[key]] || value]));
  if (Object.values(resolved).some((id) => !/^[\w-]{10,128}$/.test(id)) || new Set(Object.values(resolved)).size !== 3) invalid("La configuración de las carpetas de Google es inválida.");
  if (process.env.VERCEL_ENV === "preview" && Object.keys(defaultResources).some((key) => !process.env[resourceEnvironment[key]] || Object.values(defaultResources).includes(resolved[key]))) {
    throw new GoogleIntegrationError("La vista previa necesita una hoja y carpetas de Google de prueba.", 503, "GOOGLE_PREVIEW_NOT_ISOLATED");
  }
  return resolved;
}

const sheetsBase = "https://sheets.googleapis.com/v4/spreadsheets/";
const driveBase = "https://www.googleapis.com/drive/v3/";
const uploadBase = "https://www.googleapis.com/upload/drive/";
const maximumPhotoBytes = 20 * 1024 * 1024;
const categories = new Set(["PERFUMES", "BODY_MISTS", "INFANTIL", "CUIDADO_CAPILAR", "GIFT SET"]);
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const optionalKeys = Object.values(optionalFields).map((field) => field.key);
const editableKeys = ["brand", "name", "masterName", "masterCategory", "category", "publish", "image", ...optionalKeys];
const unifiedHeaders = ["PUBLICAR", "PORTADA", "IMAGEN", "CATEGORIA_TIENDA"];
const masterHeaders = ["ID", "MARCA", "PRODUCTO", "CATEGORIA_WEB"];
const legacyHeaders = ["ID", "MARCA", "PRODUCTO", "PUBLICAR", "IMAGEN", "CATEGORIA_WEB"];
const metadataFields = "id,name,mimeType,size,sha256Checksum,md5Checksum,parents,webViewLink,appProperties,trashed";
let tokenCache;
let photoMigrationCache;
const photoMigrationTitle = "Aleatur - Configuracion privada de fotos 2026-12";
const photoMigrationDigest = "0fd01b702a62e8ca912cd27a7895152ba5ae37427aa0bd4322f565c94e466f2b";

export class GoogleIntegrationError extends Error {
  constructor(message, status = 502, code = "GOOGLE_ERROR", details) {
    super(message);
    this.name = "GoogleIntegrationError";
    this.status = status;
    this.statusCode = status;
    this.code = code;
    if (details) this.details = details;
  }
}

function invalid(message) {
  throw new GoogleIntegrationError(message, 400, "INVALID_INPUT");
}

function conflict(message, details) {
  throw new GoogleIntegrationError(message, 409, "GOOGLE_CONFLICT", details);
}

async function accessToken(force = false, signal) {
  resources();
  const credentials = [process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, process.env.GOOGLE_REFRESH_TOKEN];
  if (credentials.some((value) => !value)) {
    throw new GoogleIntegrationError("La conexión de Google todavía necesita configuración.", 503, "GOOGLE_NOT_CONFIGURED");
  }
  const key = credentials.join("\n");
  if (!force && tokenCache?.key === key && tokenCache.expires > Date.now() + 60_000) return tokenCache.token;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: credentials[0], client_secret: credentials[1], refresh_token: credentials[2], grant_type: "refresh_token",
    }),
    signal: signal ?? AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new GoogleIntegrationError("Google requiere volver a autorizar la conexión.", 503, "GOOGLE_REAUTHORIZE");
  }
  const result = await response.json();
  if (!result.access_token || !Number.isFinite(result.expires_in)) throw new GoogleIntegrationError("Google devolvió una autorización incompleta.");
  tokenCache = { key, token: result.access_token, expires: Date.now() + result.expires_in * 1000 };
  return tokenCache.token;
}

// Check the final, normalized destination before obtaining or sending a bearer token.
export function googleApiUrl(value, uploadOnly = false) {
  let url;
  try { url = new URL(value); } catch { /* Reject invalid URLs without logging their contents. */ }
  const allowed = uploadOnly ? [uploadBase] : [sheetsBase, driveBase, uploadBase];
  if (!url || url.username || url.password || url.hash || !allowed.some((base) => url.href.startsWith(base))) {
    throw new GoogleIntegrationError("El destino de la solicitud a Google es inválido.", 502, "GOOGLE_INVALID_DESTINATION");
  }
  return url.href;
}

async function googleRequest(value, options = {}) {
  const url = googleApiUrl(value);
  const request = async (force) => fetch(url, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${await accessToken(force, options.signal)}` },
    signal: options.signal ?? AbortSignal.timeout(45_000),
    redirect: "error",
  });
  let response = await request(false);
  if (response.status === 401) response = await request(true);
  if (!response.ok) {
    const status = response.status === 404 ? 404 : response.status === 403 ? 403 : 502;
    const message = status === 404 ? "Google no encuentra el archivo solicitado." : status === 403
      ? "La conexión de Google no tiene permiso para esta operación." : "Google no pudo completar la operación. Podés reintentar.";
    throw new GoogleIntegrationError(message, status, `GOOGLE_HTTP_${response.status}`);
  }
  return response;
}

async function googleJson(url, options = {}) {
  return (await googleRequest(url, options)).json();
}

function postBody(value) {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) };
}

function columnName(index) {
  let result = "";
  for (let number = index + 1; number > 0; number = Math.floor((number - 1) / 26)) result = String.fromCharCode(65 + (number - 1) % 26) + result;
  return result;
}

function cellValue(cell) {
  const value = cell?.effectiveValue ?? cell?.userEnteredValue;
  if (value?.errorValue) throw new GoogleIntegrationError("El maestro contiene una fórmula con error.", 409, "MASTER_FORMULA_ERROR");
  return value?.stringValue ?? value?.numberValue ?? value?.boolValue ?? cell?.formattedValue ?? "";
}

function cellAt(sheet, row, column) {
  return sheet.rows[row]?.[column] ?? {};
}

function makeSheet(raw) {
  const rows = [];
  for (const data of raw.data ?? []) {
    for (let offset = 0; offset < (data.rowData?.length ?? 0); offset++) {
      const row = rows[(data.startRow ?? 0) + offset] ?? [];
      for (let index = 0; index < (data.rowData[offset].values?.length ?? 0); index++) row[(data.startColumn ?? 0) + index] = data.rowData[offset].values[index];
      rows[(data.startRow ?? 0) + offset] = row;
    }
  }
  const headers = (rows[0] ?? []).map((cell) => String(cellValue(cell)).trim());
  const names = headers.filter(Boolean);
  if (new Set(names).size !== names.length) conflict("El maestro tiene encabezados duplicados.");
  const sheet = { properties: raw.properties, rows, headers, byId: new Map(), lastRow: 0 };
  if (headers[0] !== "ID") conflict("La estructura del maestro cambió. Revisá el encabezado ID.");
  for (let row = 1; row < rows.length; row++) {
    const id = String(cellValue(cellAt(sheet, row, 0))).trim();
    if (!id) continue;
    if (!/^ALE-\d{4}$/.test(id) || sheet.byId.has(id)) conflict("El maestro tiene códigos inválidos o repetidos.");
    sheet.byId.set(id, row);
    sheet.lastRow = row;
  }
  return sheet;
}

function valueFor(sheet, row, header) {
  const index = sheet.headers.indexOf(header);
  return index < 0 || row === undefined ? "" : cellValue(cellAt(sheet, row, index));
}

function literal(sheet, row, header) {
  return String(valueFor(sheet, row, header)).trim();
}

function productFrom(workbook, id) {
  const { web, master, unified } = workbook;
  const source = unified ? master : web;
  const w = source.byId.get(id), m = master.byId.get(id);
  const rawPublish = literal(source, w, "PUBLICAR").normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase();
  if (w !== undefined && !["SI", "NO"].includes(rawPublish)) conflict(`El valor PUBLICAR de ${id} es inválido.`);
  const result = {
    id,
    brand: literal(source, w, "MARCA") || literal(master, m, "MARCA"),
    name: literal(source, w, "PRODUCTO") || literal(master, m, "PRODUCTO"),
    masterName: literal(master, m, "PRODUCTO"),
    masterCategory: literal(master, m, "CATEGORIA_WEB"),
    category: literal(source, w, unified ? "CATEGORIA_TIENDA" : "CATEGORIA_WEB"),
    publish: rawPublish === "SI",
    image: literal(source, w, "IMAGEN"),
  };
  const aliases = { concentration: ["CONCENTRACION"], description: ["DESCRIPCION"], olfactoryFamily: ["FAMILIA_OLFATIVA", "FAMILIA"], notes: ["NOTAS"] };
  for (const [key, headers] of Object.entries(aliases)) {
    const webHeader = !unified && headers.find((header) => web.headers.includes(header));
    const masterHeader = headers.find((header) => master.headers.includes(header));
    result[key] = webHeader && w !== undefined ? literal(web, w, webHeader) : masterHeader ? literal(master, m, masterHeader) : "";
  }
  if (master.headers.includes("COLOR")) result.color = catalogColor(literal(master, m, "COLOR"));
  return result;
}

async function readWorkbook() {
  const base = sheetsBase + resources().spreadsheetId;
  const metadata = await googleJson(base + "?fields=sheets(properties)");
  const targets = (metadata.sheets ?? []).map(({ properties }) => properties).filter(({ title }) => title === "Catálogo" || title === "Web");
  if (!targets.some(({ title }) => title === "Catálogo") || targets.some(({ gridProperties: grid }) => !grid || grid.rowCount > 20_000 || grid.columnCount > 100)) {
    conflict("No se pudo verificar la estructura del maestro.");
  }
  const params = new URLSearchParams({ includeGridData: "true", fields: "sheets(properties,data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,formattedValue,dataValidation))))" });
  for (const sheet of targets) params.append("ranges", `'${sheet.title}'!A1:${columnName(sheet.gridProperties.columnCount - 1)}${sheet.gridProperties.rowCount}`);
  const data = await googleJson(base + "?" + params);
  const sheets = (data.sheets ?? []).map(makeSheet);
  const web = sheets.find((item) => item.properties.title === "Web"), master = sheets.find((item) => item.properties.title === "Catálogo");
  if (!master) conflict("Falta la pestaña Catálogo.");
  const unified = unifiedHeaders.some((header) => master.headers.includes(header));
  for (const header of [...masterHeaders, ...(unified ? unifiedHeaders : [])]) {
    if (!master.headers.includes(header)) conflict(`Falta la columna ${header} de Catálogo.`);
  }
  if (!unified) {
    if (!web) conflict("El maestro todavía no se migró y falta la pestaña Web.");
    for (const header of legacyHeaders) if (!web.headers.includes(header)) conflict(`Falta la columna ${header} de Web.`);
  }
  const layout = { web, master, unified };
  const ids = [...new Set([...master.byId.keys(), ...(unified ? [] : web.byId.keys())])].sort();
  return { ...layout, products: ids.map((id) => productFrom(layout, id)) };
}

export async function readHomeColumns() {
  // Refresh once before the parallel reads. The stock timeout is only for Sheets.
  // Leave room for the response before the storefront's seven-second fallback.
  const signal = AbortSignal.timeout(5_500);
  await accessToken(false, signal);
  return Promise.all([
    readHomeRotationColumns(signal),
    readHomeStockColumns(new Date(), signal).catch((error) => {
      console.warn("Homepage stock read failed", typeof error.code === "string" ? error.code : error.name);
      return null;
    }),
  ]);
}

// Only the three columns needed to determine public, eligible homepage IDs.
export async function readHomeRotationColumns(signal) {
  const base = sheetsBase + resources().spreadsheetId + "/values:batchGet?";
  async function headers(title) {
    const params = new URLSearchParams({ ranges: `'${title}'!1:1`, majorDimension: "ROWS", valueRenderOption: "FORMATTED_VALUE" });
    return (await googleJson(base + params, { signal })).valueRanges?.[0]?.values?.[0]?.map((value) => String(value).trim()) ?? [];
  }
  const catalogHeaders = await headers("Catálogo");
  const unified = unifiedHeaders.some((header) => catalogHeaders.includes(header));
  if (unified && !unifiedHeaders.every((header) => catalogHeaders.includes(header))) conflict("La migración de Catálogo está incompleta.");
  const title = unified ? "Catálogo" : "Web";
  const source = unified ? catalogHeaders : await headers(title);
  const params = new URLSearchParams({ majorDimension: "COLUMNS", valueRenderOption: "FORMATTED_VALUE" });
  for (const header of ["ID", "PUBLICAR", "PORTADA"]) {
    const index = source.indexOf(header);
    if (index < 0 || index !== source.lastIndexOf(header)) conflict(`Revisá el encabezado ${header} en ${title}.`);
    const column = columnName(index);
    params.append("ranges", `'${title}'!${column}1:${column}`);
  }
  const data = await googleJson(base + params, { signal });
  return (data.valueRanges ?? []).map((range) => range.values?.[0] ?? []);
}

const movementPeriods = ["Ene-Feb", "Mar-Abr", "May-Jun", "Jul-Ago", "Sep-Oct", "Nov-Dic"];
const movementDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Argentina/Buenos_Aires",
  month: "numeric",
  year: "numeric",
  day: "numeric",
  hour: "numeric",
  hourCycle: "h23",
});

export async function readHomeStockColumns(date = new Date(), deadline) {
  const spreadsheetId = process.env.GOOGLE_MOVEMENTS_SPREADSHEET_ID;
  if (!spreadsheetId || process.env.VERCEL_ENV === "preview") return null;
  if (!/^[\w-]{10,128}$/.test(spreadsheetId)) {
    throw new GoogleIntegrationError("El identificador de Movimientos es inválido.", 503, "GOOGLE_MOVEMENTS_CONFIG");
  }

  const parts = Object.fromEntries(movementDate.formatToParts(date).map(({ type, value }) => [type, value]));
  const month = Number(parts.month), year = Number(parts.year);
  const index = Math.floor((month - 1) / 2);
  const title = movementPeriods[index] + " " + year;
  // Apps Script is hourly. Prefer fresh stock, and allow a short bridge only
  // on the first morning while the new sheet still has no completion marker.
  const openingWindow = year >= 2027 && month % 2 === 1 && Number(parts.day) === 1 && Number(parts.hour) < 3;
  const marker = "ALEATUR_CIERRE_V1 " + year + "-" + String(month).padStart(2, "0") + "-01";
  const timeout = AbortSignal.timeout(2_000);
  const signal = deadline ? AbortSignal.any([deadline, timeout]) : timeout;
  async function read(tab, includeMarker = false) {
    const params = new URLSearchParams({ majorDimension: "COLUMNS", valueRenderOption: "FORMATTED_VALUE" });
    params.append("ranges", "'" + tab + "'!B2:B");
    params.append("ranges", "'" + tab + "'!I2:I");
    if (includeMarker) params.append("ranges", "'" + tab + "'!S1");
    const data = await googleJson(sheetsBase + spreadsheetId + "/values:batchGet?" + params, { signal });
    return (data.valueRanges ?? []).map((range) => range.values?.[0] ?? []);
  }
  const [codes, states, readiness] = await read(title, openingWindow);
  const current = [codes, states];
  if (!openingWindow || readiness?.[0] === marker || !Array.isArray(codes) || !Array.isArray(states)) return current;
  if (codes.some((code, row) => row > 0 && /^ALE-\d{4}$/i.test(String(code).trim()) && String(states[row]).trim().toUpperCase() === "STOCK")) return current;
  const previousTitle = movementPeriods[(index + 5) % 6] + " " + (index ? year : year - 1);
  try { return await read(previousTitle); }
  catch { return current; }
}

export async function readMaster() {
  return (await readWorkbook()).products;
}

export async function readEditorial() {
  const { master } = await readWorkbook();
  for (const header of Object.values(editorialHeaders)) {
    if (!master.headers.includes(header)) conflict(`Falta la columna ${header} de Catálogo. La web no se modificó.`);
  }
  return Array.from(master.byId, ([id, row]) => ({
    id,
    masterCategory: literal(master, row, "CATEGORIA_WEB"),
    storeCategory: literal(master, row, "CATEGORIA_TIENDA"),
    ...Object.fromEntries(Object.entries(editorialHeaders).map(([key, header]) => [key, literal(master, row, header)])),
    ...(master.headers.includes("COLOR") ? { color: catalogColor(literal(master, row, "COLOR")) } : {}),
  }));
}

function normalized(key, value) {
  if (key === "publish") return value === undefined ? false : value;
  if (key === "color") return catalogColor(value);
  return value === undefined || value === null ? "" : value;
}

function validateProduct(product) {
  if (!/^ALE-\d{4}$/.test(product.id)) invalid("El código de producto es inválido.");
  for (const key of ["brand", "name", "masterName", "masterCategory", "category", "image", ...optionalKeys]) {
    if (product[key] !== undefined && (typeof product[key] !== "string" || product[key].includes("\u0000"))) invalid(`El campo ${key} es inválido.`);
  }
  if (!product.brand?.trim() || !product.name?.trim() || product.brand.length > 120 || product.name.length > 200) invalid("Completá una marca y un nombre válidos.");
  if (typeof product.publish !== "boolean") invalid("La publicación debe ser SÍ o NO.");
  if (product.category && !categories.has(product.category)) invalid("La categoría web es inválida.");
  if (product.publish && !product.category) invalid("Elegí la categoría antes de publicar.");
  if (product.image && product.image !== product.id) invalid("La imagen debe usar el código del producto.");
  for (const { key, limit } of Object.values(optionalFields)) if (product[key]?.length > limit) invalid(`El campo ${key} supera ${limit} caracteres.`);
}

function grid(sheet, row, column) {
  return { sheetId: sheet.properties.sheetId, startRowIndex: row, endRowIndex: row + 1, startColumnIndex: column, endColumnIndex: column + 1 };
}

function entered(value) {
  if (value === "" || value === null || value === undefined) return {};
  if (typeof value === "number") return { userEnteredValue: { numberValue: value } };
  return { userEnteredValue: { stringValue: String(value) } };
}

function addCell(requests, sheet, row, column, value, formula = false) {
  if (cellAt(sheet, row, column).userEnteredValue?.formulaValue && !formula) conflict("Esta celda contiene una fórmula. Revisá la estructura antes de editarla.");
  const rule = cellAt(sheet, row, column).dataValidation;
  if (!formula && rule?.strict && value !== "" && value !== null && value !== undefined) {
    const { type, values = [] } = rule.condition ?? {};
    if (type === "ONE_OF_LIST" && !values.some((option) => option.userEnteredValue === String(value))) conflict(`El valor no está permitido en ${sheet.headers[column]}.`);
    if (type === "NUMBER_GREATER" && !(Number(value) > Number(values[0]?.userEnteredValue))) conflict("El número no cumple la validación del maestro.");
    if (type === "NUMBER_GREATER_THAN_EQ" && !(Number(value) >= Number(values[0]?.userEnteredValue))) conflict("El número no cumple la validación del maestro.");
    if (type === "CUSTOM_FORMULA" && sheet.headers[column] === "IMAGEN" && value !== String(cellValue(cellAt(sheet, row, 0)))) conflict("La imagen debe coincidir con el código de su fila.");
  }
  requests.push({ updateCells: { range: grid(sheet, row, column), rows: [{ values: [formula ? { userEnteredValue: { formulaValue: value } } : entered(value)] }], fields: "userEnteredValue" } });
}

function ensureColumn(requests, sheet, header) {
  let column = sheet.headers.indexOf(header);
  if (column >= 0) return column;
  column = sheet.headers.length;
  if (column >= sheet.properties.gridProperties.columnCount) {
    requests.push({ appendDimension: { sheetId: sheet.properties.sheetId, dimension: "COLUMNS", length: 1 } });
    sheet.properties.gridProperties.columnCount++;
  }
  addCell(requests, sheet, 0, column, header);
  requests.push({ copyPaste: { source: grid(sheet, 0, Math.max(0, column - 1)), destination: grid(sheet, 0, column), pasteType: "PASTE_FORMAT" } });
  sheet.headers.push(header);
  return column;
}

function ensureRow(requests, sheet, id) {
  const existing = sheet.byId.get(id);
  if (existing !== undefined) return existing;
  const row = sheet.lastRow + 1;
  if (row >= sheet.properties.gridProperties.rowCount) {
    requests.push({ appendDimension: { sheetId: sheet.properties.sheetId, dimension: "ROWS", length: 1 } });
    sheet.properties.gridProperties.rowCount++;
  }
  if (sheet.lastRow > 0) {
    const source = { sheetId: sheet.properties.sheetId, startRowIndex: sheet.lastRow, endRowIndex: sheet.lastRow + 1, startColumnIndex: 0, endColumnIndex: sheet.headers.length };
    const destination = { ...source, startRowIndex: row, endRowIndex: row + 1 };
    for (const pasteType of ["PASTE_FORMAT", "PASTE_DATA_VALIDATION"]) requests.push({ copyPaste: { source, destination, pasteType } });
  }
  sheet.lastRow = row;
  sheet.byId.set(id, row);
  addCell(requests, sheet, row, 0, id);
  requests.push({ setDataValidation: { range: grid(sheet, row, 0), rule: { condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: `=AND(REGEXMATCH(A${row + 1};"^ALE-[0-9]{4}$");COUNTIF($A$2:$A;A${row + 1})=1)` }] }, strict: true, inputMessage: "ID principal único y estable." } } });
  return row;
}

function targetFor(workbook, key) {
  const { web, master, unified } = workbook;
  const source = unified ? master : web;
  const direct = { brand: [master, "MARCA"], name: [source, "PRODUCTO"], masterName: [master, "PRODUCTO"], masterCategory: [master, "CATEGORIA_WEB"], category: [source, unified ? "CATEGORIA_TIENDA" : "CATEGORIA_WEB"], publish: [source, "PUBLICAR"], image: [source, "IMAGEN"] };
  if (direct[key]) return direct[key];
  const header = Object.entries(optionalFields).find(([, value]) => value.key === key)?.[0];
  if (!unified && web.headers.includes(header)) return [web, header];
  if (key === "olfactoryFamily" && master.headers.includes("FAMILIA")) return [master, "FAMILIA"];
  return [master, header];
}

/** The caller serializes panel writes. Google Sheets has no conditional cell update. */
export async function writeMasterChanges(changes, { beforeWrite, visibilityOnly = false } = {}) {
  if (beforeWrite !== undefined && typeof beforeWrite !== "function") invalid("La confirmación previa a la escritura es inválida.");
  if (!Array.isArray(changes) || changes.length > 100 || changes.some((change) => !change || typeof change !== "object" || Array.isArray(change)) || new Set(changes.map((change) => change.id)).size !== changes.length) invalid("La tanda de cambios es inválida.");
  if (!changes.length) return { products: await readMaster(), updatedIds: [], changedCells: 0 };
  const workbook = await readWorkbook();
  const current = new Map(workbook.products.map((product) => [product.id, product]));
  const planned = [];
  for (const change of changes) {
    if (!/^ALE-\d{4}$/.test(change.id) || !change.after || typeof change.after !== "object" || Array.isArray(change.after) || (change.after.id && change.after.id !== change.id) || (change.before?.id && change.before.id !== change.id)) invalid("El cambio contiene un código inválido.");
    const live = current.get(change.id);
    if (change.before !== null && (!change.before || typeof change.before !== "object")) invalid("Falta la versión anterior del producto.");
    if (!live && change.before !== null) conflict(`El producto ${change.id} ya no existe en el maestro.`);
    let keys = editableKeys.filter((key) => Object.hasOwn(change.after, key) && (change.before === null || normalized(key, change.before[key]) !== normalized(key, change.after[key])));
    if (workbook.unified && keys.includes("masterName")) {
      if (normalized("name", change.after.name) !== normalized("masterName", change.after.masterName) && (change.before !== null || change.after.masterName)) {
        conflict(`El borrador de ${change.id} tiene dos nombres. Volvé a cargar la ficha y editá PRODUCTO.`);
      }
      keys = keys.filter((key) => key !== "masterName");
    }
    if (visibilityOnly && (!live || (keys.length && !(workbook.unified ? workbook.master : workbook.web).byId.has(change.id)) || keys.some((key) => key !== "publish") ||
        (live.publish !== change.before?.publish && live.publish !== change.after.publish))) {
      conflict(`Cambió la visibilidad de ${change.id} en Sheets. Revisá la selección.`);
    }
    const updates = [];
    for (const key of keys) {
      const next = normalized(key, change.after[key]);
      if (live && normalized(key, live[key]) === next) continue;
      if (live && (change.before === null || normalized(key, live[key]) !== normalized(key, change.before[key]))) conflict(`Alguien cambió ${change.id} mientras lo editabas.`, { id: change.id, field: key, current: live[key], proposed: next });
      updates.push(key);
    }
    const product = { id: change.id, brand: "", name: "", masterName: "", masterCategory: "", category: "", publish: false, image: "", ...Object.fromEntries(optionalKeys.map((key) => [key, ""])), ...live };
    for (const key of updates) product[key] = normalized(key, change.after[key]);
    if (workbook.unified || (!live && !product.masterName)) product.masterName = product.name;
    validateProduct(product);
    if (updates.length || !live) planned.push({ product, keys: updates, newProduct: !live });
    current.set(change.id, product);
  }
  const requests = [];
  let changedCells = 0;
  for (const plan of planned) {
    const { product } = plan;
    const newMaster = !workbook.master.byId.has(product.id), newWeb = !workbook.unified && !workbook.web.byId.has(product.id);
    if (newMaster) {
      const row = ensureRow(requests, workbook.master, product.id);
      for (const [header, value] of [["MARCA", product.brand], ["PRODUCTO", product.masterName || product.name], ["CATEGORIA_WEB", product.masterCategory]]) addCell(requests, workbook.master, row, ensureColumn(requests, workbook.master, header), value);
      if (workbook.unified) {
        for (const [header, value] of [["PUBLICAR", product.publish ? "SÍ" : "NO"], ["IMAGEN", product.image], ["CATEGORIA_TIENDA", product.category]]) addCell(requests, workbook.master, row, ensureColumn(requests, workbook.master, header), value);
        const imageColumn = workbook.master.headers.indexOf("IMAGEN"), imageLetter = columnName(imageColumn);
        requests.push({ setDataValidation: { range: grid(workbook.master, row, imageColumn), rule: { condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: `=OR(${imageLetter}${row + 1}="";${imageLetter}${row + 1}=$A${row + 1})` }] }, strict: true } } });
      }
    }
    if (newWeb) {
      const row = ensureRow(requests, workbook.web, product.id);
      const column = workbook.web.headers.indexOf("MARCA");
      addCell(requests, workbook.web, row, column, `=IF($A${row + 1}="";"";VLOOKUP($A${row + 1};'Catálogo'!$A:$C;2;FALSE))`, true);
      for (const [header, value] of [["PRODUCTO", product.name], ["PUBLICAR", product.publish ? "SÍ" : "NO"], ["IMAGEN", product.image], ["CATEGORIA_WEB", product.category]]) addCell(requests, workbook.web, row, ensureColumn(requests, workbook.web, header), value);
      const imageColumn = workbook.web.headers.indexOf("IMAGEN"), imageLetter = columnName(imageColumn);
      requests.push({ setDataValidation: { range: grid(workbook.web, row, imageColumn), rule: { condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: `=OR(${imageLetter}${row + 1}="";${imageLetter}${row + 1}=$A${row + 1})` }] }, strict: true, inputMessage: "Usar el ID principal cuando exista la imagen correspondiente." } } });
    }
    for (const key of plan.keys) {
      const [sheet, header] = targetFor(workbook, key);
      if ((newWeb && sheet === workbook.web && !optionalKeys.includes(key)) ||
          (newMaster && sheet === workbook.master && (["brand", "masterName", "masterCategory"].includes(key) ||
            (workbook.unified && ["name", "publish", "image", "category"].includes(key))))) continue;
      const row = sheet.byId.get(product.id), column = ensureColumn(requests, sheet, header);
      if (row === undefined) conflict(`Falta la fila de ${product.id}.`);
      const value = key === "publish" ? (product.publish ? "SÍ" : "NO") : product[key];
      addCell(requests, sheet, row, column, value);
    }
  }
  changedCells = requests.filter((request) => request.updateCells).length;
  if (requests.length) {
    if (beforeWrite) await beforeWrite();
    await googleJson(sheetsBase + resources().spreadsheetId + ":batchUpdate", postBody({ requests }));
  }
  const products = await readMaster();
  if (visibilityOnly) {
    const confirmed = new Map(products.map((product) => [product.id, product.publish]));
    for (const change of changes) if (confirmed.get(change.id) !== change.after.publish) {
      conflict(`Sheets no confirmó la visibilidad de ${change.id}.`);
    }
  }
  for (const plan of planned) {
    const live = products.find((product) => product.id === plan.product.id);
    for (const key of plan.keys) if (normalized(key, live?.[key]) !== normalized(key, plan.product[key])) conflict(`Google guardó un valor inesperado para ${plan.product.id}.`, { id: plan.product.id, field: key });
  }
  return { products, updatedIds: planned.map((plan) => plan.product.id), changedCells };
}

function fileId(value) {
  if (typeof value !== "string" || !/^[\w-]{10,128}$/.test(value)) invalid("El identificador de la foto es inválido.");
  return value;
}

async function loadPhotoMigration() {
  if (process.env.VERCEL_ENV === "preview" ||
      (process.env.VERCEL_ENV !== "production" && process.env.ALEATUR_PHOTO_LIBRARY_CUTOVER !== "1")) return null;
  const { photosFolderId, pendingFolderId } = resources();
  const credentialKey = process.env.GOOGLE_REFRESH_TOKEN;
  if (photoMigrationCache?.credentialKey === credentialKey && photoMigrationCache.expires > Date.now()) return photoMigrationCache.promise;
  const promise = (async () => {
    const query = new URLSearchParams({
      q: "name = '" + photoMigrationTitle + "' and 'me' in owners and trashed = false and mimeType = 'application/vnd.google-apps.document'",
      fields: "nextPageToken,files(id,ownedByMe)",
      pageSize: "10",
    });
    const { files = [], nextPageToken } = await googleJson(driveBase + "files?" + query);
    if (nextPageToken || files.length !== 1 || !files[0].ownedByMe) {
      throw new GoogleIntegrationError("No se encontró una configuración privada de fotos de Aleatur única y propia.", 503, "PHOTO_MIGRATION_CONFIG");
    }
    const response = await googleRequest(driveBase + "files/" + fileId(files[0].id) + "/export?mimeType=text%2Fplain");
    try {
      return parsePhotoMigration(await response.text(), photoMigrationDigest, [photosFolderId, pendingFolderId]);
    } catch (error) {
      throw new GoogleIntegrationError("La configuración privada de fotos de Aleatur no coincide con la migración verificada.", 503, "PHOTO_MIGRATION_CONFIG");
    }
  })();
  photoMigrationCache = { credentialKey, expires: Date.now() + 60_000, promise };
  try { return await promise; } catch (error) {
    if (photoMigrationCache?.promise === promise) photoMigrationCache = undefined;
    throw error;
  }
}

function checkedPhoto(metadata, expected) {
  const { photosFolderId, pendingFolderId } = resources();
  const allowed = expected ? [expected.parent] : [photosFolderId, pendingFolderId];
  if (metadata?.trashed || !metadata?.parents?.some((parent) => allowed.includes(parent))) {
    throw new GoogleIntegrationError("La foto debe estar en una carpeta autorizada de Aleatur.", 403, "PHOTO_OUTSIDE_LIBRARY");
  }
  if (expected && (metadata.id !== expected.id || metadata.sha256Checksum !== expected.sha256)) conflict("La copia de Aleatur no coincide con la foto verificada.");
  if (!imageTypes.has(metadata.mimeType)) invalid("Elegí una imagen JPEG, PNG, WebP o AVIF.");
  if (!Number.isSafeInteger(Number(metadata.size)) || Number(metadata.size) < 1 || Number(metadata.size) > maximumPhotoBytes) invalid("La imagen debe pesar hasta 20 MB.");
  return metadata;
}

export async function getPhotoMetadata(id) {
  const requested = fileId(id);
  const migration = await loadPhotoMigration();
  const replacement = migration?.byOld.get(requested) ?? migration?.byNew.get(requested);
  const metadata = checkedPhoto(await googleJson(driveBase + "files/" + (replacement?.id ?? requested) + "?" + new URLSearchParams({ fields: metadataFields })), replacement);
  return replacement ? { ...metadata, requestedFileId: requested, migratedSource: true } : metadata;
}

export async function listPhotos() {
  const migration = await loadPhotoMigration();
  const { photosFolderId, pendingFolderId } = resources();
  const folders = [[photosFolderId, "photos"], [pendingFolderId, "pending"]];
  if (migration) folders.push([migration.photosFolder, "photos"]);
  const groups = await Promise.all(folders.map(async ([folderId, folder]) => {
    const photos = [];
    let pageToken;
    let itemsSeen = 0;
    const tokens = new Set();
    do {
      const params = new URLSearchParams({ q: `'${folderId}' in parents and trashed = false`, fields: `nextPageToken,files(${metadataFields})`, pageSize: "100", orderBy: "name" });
      if (pageToken) params.set("pageToken", pageToken);
      const result = await googleJson(driveBase + "files?" + params);
      for (const photo of result.files ?? []) {
        itemsSeen++;
        if (!imageTypes.has(photo.mimeType) || migration?.byOld.has(photo.id)) continue;
        if (folderId === migration?.photosFolder) {
          const expected = migration.byNew.get(photo.id);
          if (!expected || expected.parent !== folderId) continue;
          checkedPhoto(photo, expected);
        }
        const code = photo.appProperties?.aleaturId ?? /^ALE[- ](\d{4})\b/i.exec(photo.name)?.[1];
        const productId = /^\d{4}$/.test(code ?? "") ? `ALE-${code}` : /^ALE-\d{4}$/.test(code ?? "") ? code : null;
        photos.push({ id: photo.id, name: photo.name, productId, mimeType: photo.mimeType, bytes: Number(photo.size), sha256: photo.sha256Checksum ?? null, url: photo.webViewLink ?? `https://drive.google.com/file/d/${photo.id}/view`, folder });
      }
      pageToken = result.nextPageToken;
      if (itemsSeen > 10_000 || (pageToken && tokens.has(pageToken))) throw new GoogleIntegrationError("La biblioteca requiere una consulta más acotada.", 503);
      if (pageToken) tokens.add(pageToken);
    } while (pageToken);
    return photos;
  }));
  return groups.flat();
}

export async function readPhoto(id) {
  const metadata = await getPhotoMetadata(id);
  const response = await googleRequest(driveBase + "files/" + fileId(metadata.id) + "?alt=media");
  const length = Number(response.headers.get("content-length"));
  if (length > maximumPhotoBytes) invalid("La imagen supera 20 MB.");
  const parts = [];
  let received = 0;
  for await (const part of response.body) {
    received += part.length;
    if (received > maximumPhotoBytes) invalid("La imagen supera 20 MB.");
    parts.push(part);
  }
  if (received !== Number(metadata.size)) conflict("La foto cambió durante la descarga.");
  const bytes = Buffer.concat(parts);
  if (metadata.sha256Checksum && createHash("sha256").update(bytes).digest("hex") !== metadata.sha256Checksum) conflict("La foto cambió durante la descarga.");
  return { bytes, metadata };
}

export async function startUpload({ id, name, mimeType, bytes }) {
  if (!/^ALE-\d{4}$/.test(id)) invalid("Elegí un producto antes de subir la foto.");
  if (!imageTypes.has(mimeType) || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > maximumPhotoBytes) invalid("Elegí una foto válida de hasta 20 MB.");
  if (typeof name !== "string" || !name.trim() || name.length > 200 || /[\u0000-\u001f\/\\]/.test(name)) invalid("El nombre de foto es inválido.");
  const extension = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/avif": ".avif" }[mimeType];
  const label = name.replace(/\.(jpe?g|png|webp|avif)$/i, "").replace(/^ALE[- ]\d{4}\s*-\s*/i, "").trim();
  if (!label) invalid("El nombre de foto es inválido.");
  const reserved = await googleJson(driveBase + "files/generateIds?count=1&space=drive&type=files");
  const reservedId = fileId(reserved.ids?.[0]);
  const filename = `${id} - ${label}${extension}`;
  const response = await googleRequest(uploadBase + "v3/files?uploadType=resumable&fields=" + encodeURIComponent(metadataFields), {
    ...postBody({ id: reservedId, name: filename, mimeType, parents: [resources().pendingFolderId], appProperties: { aleaturId: id } }),
    headers: { "Content-Type": "application/json", "X-Upload-Content-Type": mimeType, "X-Upload-Content-Length": String(bytes) },
  });
  const uploadUrl = googleApiUrl(response.headers.get("location"), true);
  return { fileId: reservedId, name: filename, uploadUrl, bytes, mimeType };
}

export async function archivePhoto(id) {
  const photo = await getPhotoMetadata(id);
  if (photo.migratedSource || (photo.parents.includes(resources().photosFolderId) && !photo.parents.includes(resources().pendingFolderId))) return photo;
  const query = new URLSearchParams({ addParents: resources().photosFolderId, removeParents: resources().pendingFolderId, fields: metadataFields });
  const updated = checkedPhoto(await googleJson(driveBase + "files/" + fileId(id) + "?" + query, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" }));
  if (!updated.parents.includes(resources().photosFolderId) || updated.parents.includes(resources().pendingFolderId)) conflict("Google no confirmó el archivo de la foto.");
  return updated;
}
