#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { catalogColor, optionalFields, validateOptionalFields } from "../src/data/catalog-fields.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = process.argv[2] ? path.resolve(process.argv[2]) : null;
const outputPath = process.argv[3]
  ? path.resolve(process.argv[3])
  : path.join(root, "src", "data", "catalog.generated.json");
const assetsPath = path.join(root, "public", "products");
const expectedHeaders = ["ID", "MARCA", "PRODUCTO", "PUBLICAR", "IMAGEN"];
const masterAliases = { VOLUMEN: ["ML"], PUBLICO: ["PÚBLICO"], FAMILIA_OLFATIVA: ["FAMILIA"], REFERENCIA_OLFATIVA: ["REFERENCIA"] };
const ignoredHeaders = ["PRIORIDAD_WEB", "PRESENTACION", "CODIGO_MARCA", "PORTADA", "NOMBRE_WEB"]; // Older exports may still contain the ignored name override.
const acceptedHeaders = new Set([...expectedHeaders, ...Object.keys(optionalFields), ...Object.values(masterAliases).flat(), ...ignoredHeaders, "CATEGORIA_WEB", "CATEGORIA_TIENDA"]);
const allowedCategories = new Set(["PERFUMES", "BODY_MISTS", "INFANTIL", "CUIDADO_CAPILAR", "GIFT SET"]);

if (!sourcePath || !existsSync(sourcePath)) {
  throw new Error("Usage: npm run sync:catalog -- <exported-catalog-columns.csv> [output.json]");
}

function parseCsv(input) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted && character === '"' && input[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }

  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }

  if (quoted) throw new Error("Invalid CSV: unterminated quoted value");
  return rows;
}

const rows = parseCsv(readFileSync(sourcePath, "utf8").replace(/^\uFEFF/, ""));
const headers = rows.shift()?.map((value) => value.trim()) ?? [];
if (expectedHeaders.some((header) => !headers.includes(header))
  || (!headers.includes("CATEGORIA_TIENDA") && !headers.includes("CATEGORIA_WEB"))
  || headers.some((header) => !acceptedHeaders.has(header))
  || new Set(headers).size !== headers.length) throw new Error(`Unexpected CSV headers: ${headers.join(", ")}`);
const columns = Object.fromEntries(headers.map((header, index) => [header, index]));
if (rows.length === 0) throw new Error("Catalog CSV must contain at least one product; the existing snapshot was not changed");

const catalog = rows.map((row, index) => {
  if (row.length !== headers.length) throw new Error(`Unexpected column count on CSV row ${index + 2}`);
  const [id, brand, name, publishValue, image] = expectedHeaders.map((header) => row[columns[header]].trim());
  const category = row[columns.CATEGORIA_TIENDA ?? columns.CATEGORIA_WEB].trim();
  const publishKey = publishValue.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase();

  if (!/^ALE-\d{4}$/.test(id)) throw new Error(`Invalid ID on CSV row ${index + 2}: ${id}`);
  if (!brand || !name) throw new Error(`Missing brand or product on CSV row ${index + 2}`);
  if (!new Set(["SI", "NO"]).has(publishKey)) throw new Error(`Invalid PUBLICAR value for ${id}: ${publishValue}`);
  if (image !== id && (publishKey === "SI" || image !== "")) throw new Error(`Image key must match ID for ${id}: ${image}`);
  if (!allowedCategories.has(category) && (publishKey === "SI" || category !== "")) throw new Error(`Invalid category for ${id}: ${category}`);

  for (const extension of publishKey === "SI" ? ["avif", "webp"] : []) {
    const asset = path.join(assetsPath, `${image}.${extension}`);
    if (!existsSync(asset)) throw new Error(`Missing product image: ${asset}`);
  }

  const product = { id, brand, name, publish: publishKey === "SI", image, category };
  for (const [header, { key }] of Object.entries(optionalFields)) {
    const sourceHeader = [header, ...(masterAliases[header] ?? [])].find((candidate) => Object.hasOwn(columns, candidate));
    const raw = row[columns[sourceHeader]]?.trim();
    const value = key === "color" ? catalogColor(raw) : raw;
    if (value) product[key] = sourceHeader === "ML" && /^\d+(?:[.,]\d+)?$/.test(value) ? value + " ml" : value;
  }
  validateOptionalFields(product);
  return product;
});

const ids = catalog.map((product) => product.id);
const published = catalog.filter((product) => product.publish);
if (new Set(ids).size !== ids.length) throw new Error("Catalog IDs must be unique");

writeFileSync(outputPath, `${JSON.stringify(published, null, 2)}\n`, "utf8");
console.log(`Generated ${path.relative(root, outputPath)} from ${published.length} published products in ${catalog.length} CSV rows.`);
