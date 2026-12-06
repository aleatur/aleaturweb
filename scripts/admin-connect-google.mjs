import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { GOOGLE_RESOURCES } from "../server/admin/google.mjs";
import { ensureJobSecret, ensureProviderOverwrite, escapeHtml, installSecrets, isMain, listenLoopback, loadState, openBrowser, parseFlags, preflight, saveState, target, withProvisioningLock } from "./lib/admin-credentials.mjs";

const scopes = ["https://www.googleapis.com/auth/drive", "https://www.googleapis.com/auth/spreadsheets"];
const tokenEndpoint = "https://oauth2.googleapis.com/token";

export function googleClient(document) {
  const type = document.installed ? "installed" : "web";
  const client = document[type];
  if (!client || typeof client.client_id !== "string" || !/^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/.test(client.client_id) || typeof client.client_secret !== "string" || !client.client_secret || client.client_secret.length > 4096) throw new Error("Choose the downloaded Google OAuth Web or Desktop client JSON.");
  return { type, clientId: client.client_id, clientSecret: client.client_secret, redirectUris: client.redirect_uris ?? [] };
}

export function callbackSettings(client, provided) {
  if (client.type === "installed" && !provided) return { hostname: "127.0.0.1", port: 0, pathname: "/oauth2/callback" };
  let uri;
  try { uri = new URL(provided ?? client.redirectUris.find((value) => value.startsWith("http://127.0.0.1:") || value.startsWith("http://localhost:"))); }
  catch { throw new Error("The Web client needs an authorized loopback callback, for example http://127.0.0.1:53682/oauth2/callback."); }
  if (uri.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(uri.hostname) || !uri.port || uri.username || uri.password || uri.search || uri.hash || uri.pathname !== "/oauth2/callback") throw new Error("Use an HTTP loopback callback with an explicit port and /oauth2/callback path.");
  if (client.type === "web" && !client.redirectUris.includes(uri.href)) throw new Error("The callback must be present in the Web client JSON's authorized redirect URIs.");
  return { hostname: uri.hostname.replace(/^\[|\]$/g, ""), port: Number(uri.port), pathname: uri.pathname };
}

export function authorizationUrl({ clientId, redirectUri, state, verifier }) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: scopes.join(" "), access_type: "offline", prompt: "select_account consent", state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" }).toString();
  return url.href;
}

async function tokenRequest(parameters) {
  const response = await fetch(tokenEndpoint, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(parameters), signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Google did not issue the credentials (HTTP ${response.status}). Check the consent application and retry.`);
  return response.json();
}

export async function authorizeGoogle(client, { redirectUri, open = true } = {}) {
  const settings = callbackSettings(client, redirectUri);
  const verifier = randomBytes(48).toString("base64url");
  const state = randomBytes(32).toString("base64url");
  let grant, fail;
  const codePromise = new Promise((resolve, reject) => { grant = resolve; fail = reject; });
  codePromise.catch(() => {});
  let authorization;
  const local = await listenLoopback({ ...settings, handler(req, res, origin) {
    const url = new URL(req.url, origin);
    if (url.pathname === "/") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(`<html lang="es"><title>Conectar Google con Aleatur</title><h1>Conectar Google con Aleatur</h1><p>Elegí la cuenta de la perfumería que administra la hoja y las fotos.</p><a href="${escapeHtml(authorization)}">Continuar con Google</a></html>`);
      return;
    }
    if (url.pathname !== settings.pathname) { res.writeHead(404).end("Not found"); return; }
    const returned = url.searchParams.get("state") ?? "";
    if (returned.length !== state.length || !timingSafeEqual(Buffer.from(returned), Buffer.from(state))) { res.writeHead(400).end("Invalid state. Return to the original setup tab."); return; }
    const code = url.searchParams.get("code");
    if (url.searchParams.has("error") || !code || code.length > 4096) {
      res.writeHead(400).end("Google authorization was cancelled. Return to the terminal.");
      fail(new Error("Google authorization was cancelled."));
      return;
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end("<html lang='es'><title>Google autorizado</title><p>Autorización recibida. Volvé a la terminal para comprobar la conexión.</p></html>");
    grant(code);
  } });
  const callback = local.origin + settings.pathname;
  authorization = authorizationUrl({ clientId: client.clientId, redirectUri: callback, state, verifier });
  console.log(`Open ${local.origin}/ and authorize the perfumery account.`);
  const timeout = setTimeout(() => fail(new Error("Google setup expired after ten minutes. Run the helper again.")), 10 * 60 * 1000);
  try {
    if (open) await openBrowser(`${local.origin}/`);
    const code = await codePromise;
    const response = await tokenRequest({ grant_type: "authorization_code", client_id: client.clientId, client_secret: client.clientSecret, redirect_uri: callback, code, code_verifier: verifier });
    if (!response.refresh_token) throw new Error("Google did not return a refresh token. Reauthorize the client with offline consent.");
    const granted = new Set((response.scope ?? "").split(" "));
    if (!scopes.every((scope) => granted.has(scope))) throw new Error("Google did not grant both required Drive and Sheets scopes.");
    return { clientId: client.clientId, clientSecret: client.clientSecret, refreshToken: response.refresh_token, authorizedAt: new Date().toISOString() };
  } finally {
    clearTimeout(timeout);
    local.server.closeAllConnections();
    await new Promise((resolve) => local.server.close(resolve));
  }
}

export async function verifyGoogle(credentials, { expectedAccount = credentials.accountEmail } = {}) {
  const response = await tokenRequest({ grant_type: "refresh_token", client_id: credentials.clientId, client_secret: credentials.clientSecret, refresh_token: credentials.refreshToken });
  if (!response.access_token) throw new Error("Google did not renew the access token.");
  const urls = [
    `https://sheets.googleapis.com/v4/spreadsheets/${GOOGLE_RESOURCES.spreadsheetId}?fields=spreadsheetId,properties(title),sheets(properties(title))`,
    `https://www.googleapis.com/drive/v3/files/${GOOGLE_RESOURCES.spreadsheetId}?fields=id,capabilities(canEdit)`,
    ...[GOOGLE_RESOURCES.photosFolderId, GOOGLE_RESOURCES.pendingFolderId].map((id) => `https://www.googleapis.com/drive/v3/files/${id}?fields=id,mimeType,capabilities(canAddChildren,canEdit)`),
  ];
  const records = await Promise.all(urls.map(async (url) => {
    const result = await fetch(url, { headers: { Authorization: `Bearer ${response.access_token}` }, signal: AbortSignal.timeout(20000) });
    if (!result.ok) throw new Error(`The authorized Google account cannot access an Aleatur resource (HTTP ${result.status}).`);
    return result.json();
  }));
  if (records[0].spreadsheetId !== GOOGLE_RESOURCES.spreadsheetId || !["Web", "Catálogo"].every((name) => records[0].sheets.some((sheet) => sheet.properties.title === name))) throw new Error("The master does not contain the expected tabs.");
  if (records[1].id !== GOOGLE_RESOURCES.spreadsheetId || !records[1].capabilities?.canEdit) throw new Error("The authorized Google account needs editing access to the master spreadsheet.");
  for (const folder of records.slice(2)) if (folder.mimeType !== "application/vnd.google-apps.folder" || !folder.capabilities?.canAddChildren || !folder.capabilities?.canEdit) throw new Error("The authorized Google account needs editing access to both photo folders.");
  const account = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", { headers: { Authorization: `Bearer ${response.access_token}` }, signal: AbortSignal.timeout(20000) });
  if (!account.ok) throw new Error("Google could not confirm the authorized account.");
  const email = (await account.json()).user?.emailAddress;
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error("Google did not return the authorized account identity.");
  if (expectedAccount && expectedAccount.toLowerCase() !== email.toLowerCase()) throw new Error("The authorized Google account differs from --account-email or the saved connection.");
  // Read permissions are checked above. The release worker performs cell-level
  // conflict checks when it writes an explicitly approved publication.
  return { accountEmail: email };
}

export async function main(args = process.argv.slice(2)) {
  const flags = parseFlags(args, { "--credentials-file": "value", "--redirect-uri": "value", "--account-email": "value", "--no-open": "boolean", "--apply": "boolean", "--rotate-google": "boolean", "--rotate-job-secret": "boolean", "--import-job-secret-file": "value", "--help": "boolean" });
  if (flags["--help"]) {
    console.log("node scripts/admin-connect-google.mjs --credentials-file <client.json> [--account-email <perfumery-email>] [--redirect-uri <loopback>] [--apply] [--rotate-google] [--no-open]\nRerun with --apply to reuse the local encrypted checkpoint. Rotation needs --rotate-google or --rotate-job-secret.");
    return;
  }
  const state = await loadState();
  const remote = flags["--apply"] ? await preflight() : null;
  if (remote) ensureProviderOverwrite(state, remote, "google", flags["--rotate-google"]);
  if (state.google && flags["--credentials-file"] && !flags["--rotate-google"]) throw new Error("Google is already connected locally. Rerun without --credentials-file to reuse it, or add --rotate-google.");
  if (!state.google || flags["--rotate-google"]) {
    if (!flags["--credentials-file"]) throw new Error("Download the Google OAuth client JSON, then provide --credentials-file <path>.");
    let document;
    try { document = JSON.parse(await readFile(path.resolve(flags["--credentials-file"]), "utf8")); }
    catch { throw new Error("The selected Google OAuth client file could not be read as JSON."); }
    const credentials = await authorizeGoogle(googleClient(document), { redirectUri: flags["--redirect-uri"], open: !flags["--no-open"] });
    const identity = await verifyGoogle(credentials, { expectedAccount: flags["--account-email"] });
    state.google = { ...credentials, ...identity };
    await saveState(state);
  } else {
    const identity = await verifyGoogle(state.google, { expectedAccount: flags["--account-email"] ?? state.google.accountEmail });
    state.google = { ...state.google, ...identity };
    await saveState(state);
  }
  console.log(`Google refresh and access to the Aleatur resources verified for ${state.google.accountEmail}.`);
  if (!flags["--apply"]) { console.log("Credentials are stored locally with Windows CurrentUser DPAPI. Rerun with --apply to configure production."); return; }
  const currentRemote = await preflight();
  ensureProviderOverwrite(state, currentRemote, "google", flags["--rotate-google"]);
  const jobSecret = await ensureJobSecret(state, remote, { rotate: flags["--rotate-job-secret"], importFile: flags["--import-job-secret-file"] });
  state.google.installationAuthorized = true;
  await saveState(state);
  await installSecrets({ GOOGLE_CLIENT_ID: state.google.clientId, GOOGLE_CLIENT_SECRET: state.google.clientSecret, GOOGLE_REFRESH_TOKEN: state.google.refreshToken, ALEATUR_JOB_SECRET: jobSecret, ADMIN_ORIGIN: target.origin }, { remote: currentRemote });
}

if (isMain(import.meta.url)) (process.argv.includes("--help") ? main() : withProvisioningLock(() => main())).catch((error) => { console.error(error.message); process.exitCode = 1; });
