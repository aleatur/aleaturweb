export const SELECTION_KEY = "aleatur.selection.v1";
export function parseSelection(value) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id) => typeof id === "string" && /^ALE-\d{4}$/.test(id)))].slice(0, 1000) : [];
  } catch { return []; }
}

export function restoreSelection(browser) {
  try {
    const fallback = browser.history.state?.[SELECTION_KEY];
    if (Array.isArray(fallback)) return { ids: parseSelection(JSON.stringify(fallback)), persistent: false };
  } catch { /* Persistent storage can still be used if history state is unavailable. */ }
  try { return { ids: parseSelection(browser.localStorage.getItem(SELECTION_KEY)), persistent: true }; }
  catch { return { ids: [], persistent: false }; }
}

export function rememberSelection(ids, persistent, browser) {
  try {
    const state = { ...browser.history.state };
    if (persistent) delete state[SELECTION_KEY];
    else state[SELECTION_KEY] = ids;
    browser.history.replaceState(state, "");
    return true;
  } catch { return false; }
}

export function saveSelection(ids, browser) {
  let persistent = false;
  try {
    browser.localStorage.setItem(SELECTION_KEY, JSON.stringify(ids));
    persistent = true;
  } catch { /* The current tab retains its list when persistent storage is blocked. */ }
  rememberSelection(ids, persistent, browser);
  return persistent;
}
