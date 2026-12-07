import { isDeepStrictEqual } from "node:util";
import { applyProductChanges } from "../../src/data/admin-content.js";
import { problem } from "./drafts.mjs";

export function visibilityRequest(items) {
  if (!Array.isArray(items) || !items.length || items.length > 100 || items.some((item) =>
    !item || typeof item.id !== "string" || !/^ALE-\d{4}$/.test(item.id) ||
    [item.master, item.online, item.publish].some((value) => typeof value !== "boolean")) ||
    new Set(items.map((item) => item.id)).size !== items.length) {
    throw problem(400, "Elegí entre 1 y 100 fichas distintas para esta tanda.");
  }
  return items.map(({ id, master, online, publish }) => ({ id, master, online, publish }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function freezeVisibility(items, draft, master, catalog) {
  const rows = new Map(master.map((row) => [row.id, row]));
  const live = new Set(catalog.filter((row) => row.publish).map((row) => row.id));
  const staged = new Map(draft.products.map((change) => [change.id, change]));
  const changes = items.map(({ id, master: expected, online, publish }) => {
    const row = rows.get(id);
    const change = staged.get(id);
    const target = change && change.before?.publish !== change.after.publish ? change.after.publish : row?.publish;
    if (!row || change?.before === null || row.publish !== expected || live.has(id) !== online ||
        target !== publish || (publish === online && publish === expected)) {
      throw problem(409, `Cambió el estado de ${id}. Actualizá los datos y revisá la selección.`);
    }
    return { id, before: row, after: { ...row, publish }, reconcilePublish: true };
  });
  try { applyProductChanges(catalog, changes); }
  catch (error) { throw problem(409, `Esta tanda no puede salir sola: ${error.message}`); }
  return changes;
}

export function keepUnpublishedDraft(body, applied) {
  const byId = new Map(applied.map((change) => [change.id, change.after.publish]));
  return { ...body, products: body.products.flatMap((change) => {
    if (!byId.has(change.id) || !change.before) return [change];
    const publish = byId.get(change.id);
    const before = { ...change.before, publish };
    const after = { ...change.after, publish };
    return isDeepStrictEqual(before, after) ? [] : [{ id: change.id, before, after }];
  }) };
}
