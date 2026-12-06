import { createPrivateKey, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { githubAppJwt } from "../server/admin/github.mjs";
import { ensureJobSecret, ensureProviderOverwrite, escapeHtml, gh, installSecrets, isMain, listenLoopback, loadState, openBrowser, parseFlags, preflight, saveState, target, withProvisioningLock } from "./lib/admin-credentials.mjs";

export function validateGitHubCredentials({ appId, installationId, privateKey }) {
  if (!/^\d+$/.test(String(appId)) || (installationId && !/^\d+$/.test(String(installationId)))) throw new Error("Use the numeric GitHub App ID and installation ID.");
  let key;
  try { key = createPrivateKey(privateKey); } catch { throw new Error("The selected file is not a valid GitHub App PEM private key."); }
  if (key.asymmetricKeyType !== "rsa" || key.asymmetricKeyDetails.modulusLength < 2048) throw new Error("A GitHub App RSA key of at least 2048 bits is required.");
  return { appId: String(appId), installationId: installationId ? String(installationId) : undefined, privateKey };
}

async function api(route, token, options = {}) {
  const response = await fetch(`https://api.github.com${route}`, { ...options, headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw Object.assign(new Error(`GitHub could not verify the app or installation (HTTP ${response.status}).`), { status: response.status });
  return response.json();
}

export function appManifest(origin, callback) {
  return {
    name: "Aleatur Admin Publisher",
    url: origin,
    redirect_url: callback,
    hook_attributes: { url: origin, active: false },
    public: false,
    default_permissions: { actions: "write", contents: "write", metadata: "read" },
    default_events: [],
  };
}

export async function verifyGitHub(credentials, { waitForInstallation = false, open = true } = {}) {
  const valid = validateGitHubCredentials(credentials);
  const jwt = () => githubAppJwt(valid);
  const app = await api("/app", jwt());
  if (String(app.id) !== valid.appId || app.owner?.login?.toLowerCase() !== "aleatur" || app.permissions?.contents !== "write" || app.permissions?.actions !== "write") throw new Error("The app must belong to Aleatur and have Contents and Actions write permissions.");
  let installation;
  const deadline = Date.now() + (waitForInstallation ? 10 * 60 * 1000 : 0);
  if (waitForInstallation) {
    const url = `https://github.com/apps/${encodeURIComponent(app.slug)}/installations/new`;
    console.log(`Install the app on Aleatur, selecting only aleaturweb. Open ${url}`);
    if (open) await openBrowser(url);
  }
  do {
    try {
      installation = await api(valid.installationId ? `/app/installations/${valid.installationId}` : `/repos/${target.repository}/installation`, jwt());
      break;
    } catch (error) {
      if (!waitForInstallation || error.status !== 404 || Date.now() >= deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  } while (Date.now() < deadline);
  if (!installation || installation.account?.login?.toLowerCase() !== "aleatur" || String(installation.app_id) !== valid.appId || installation.suspended_at || installation.repository_selection !== "selected" || installation.permissions?.contents !== "write" || installation.permissions?.actions !== "write") throw new Error("The installation must be active in Aleatur with Contents and Actions write access and selected repository access.");
  const token = await api(`/app/installations/${installation.id}/access_tokens`, jwt(), { method: "POST", body: JSON.stringify({ permissions: { contents: "read" } }) });
  if (!token.token) throw new Error("GitHub did not issue a repository installation token.");
  const repositories = await api("/installation/repositories?per_page=100", token.token);
  if (repositories.total_count !== 1 || repositories.repositories?.[0]?.full_name?.toLowerCase() !== target.repository) throw new Error("The issued token must be limited to aleatur/aleaturweb.");
  return { ...valid, installationId: String(installation.id), slug: app.slug };
}

export async function createFromManifest({ open = true, pending, onPending = async () => {}, port = 0 } = {}) {
  const owner = JSON.parse((await gh(["api", "users/aleatur"])).stdout);
  if (!["User", "Organization"].includes(owner.type)) throw new Error("Could not verify the Aleatur GitHub account.");
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("The local callback port is invalid.");
  if (pending && (!/^[A-Za-z0-9_-]{43}$/.test(pending.state) || !Number.isInteger(pending.port) || pending.port < 1 || pending.port > 65535)) throw new Error("The saved GitHub manifest handshake is invalid.");
  if (pending && port && port !== pending.port) throw new Error("Reuse the saved callback port to finish the pending GitHub App creation.");
  const state = pending?.state ?? randomBytes(32).toString("base64url");
  let resolveCode, rejectCode;
  const codePromise = new Promise((resolve, reject) => { resolveCode = resolve; rejectCode = reject; });
  codePromise.catch(() => {});
  let manifest;
  const createUrl = new URL(owner.type === "Organization" ? "https://github.com/organizations/aleatur/settings/apps/new" : "https://github.com/settings/apps/new");
  createUrl.searchParams.set("state", state);
  const local = await listenLoopback({ port: pending?.port ?? port, handler(req, res, origin) {
    const url = new URL(req.url, origin);
    if (url.pathname === "/") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(`<html lang="es"><title>Crear publicador Aleatur</title><h1>Crear publicador de Aleatur</h1><p>Ingresá a GitHub con la cuenta de Aleatur. Se solicitará permiso para publicar contenido y ejecutar el flujo de publicaciones.</p><form action="${escapeHtml(createUrl.href)}" method="post"><input type="hidden" name="manifest" value="${escapeHtml(JSON.stringify(manifest))}"><button type="submit">Crear GitHub App en Aleatur</button></form></html>`);
      return;
    }
    if (url.pathname !== "/github/callback") { res.writeHead(404).end("Not found"); return; }
    const returned = url.searchParams.get("state") ?? "";
    if (returned.length !== state.length || !timingSafeEqual(Buffer.from(returned), Buffer.from(state))) { res.writeHead(400).end("Invalid state. Return to the original setup page."); return; }
    const code = url.searchParams.get("code");
    if (!code || !/^[A-Za-z0-9_-]{10,256}$/.test(code)) { res.writeHead(400).end("The GitHub setup did not return a code."); return; }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end("<html lang='es'><title>App creada</title><p>Aplicación creada. Volvé a la terminal para completar su instalación.</p></html>");
    resolveCode(code);
  } });
  manifest = appManifest(target.origin, `${local.origin}/github/callback`);
  const timeout = setTimeout(() => rejectCode(new Error("The GitHub manifest listener paused after thirty minutes. Rerun the helper to resume the same local URL.")), 30 * 60 * 1000);
  try {
    await onPending({ state, port: Number(new URL(local.origin).port), createdAt: pending?.createdAt ?? new Date().toISOString() });
    console.log(`Open ${local.origin}/ to create the GitHub App under Aleatur.`);
    if (open) await openBrowser(`${local.origin}/`);
    const code = await codePromise;
    const app = await api(`/app-manifests/${encodeURIComponent(code)}/conversions`, null, { method: "POST" });
    if (app.owner?.login?.toLowerCase() !== "aleatur") throw new Error("The app was created in another account. Create it under Aleatur before continuing.");
    return validateGitHubCredentials({ appId: app.id, privateKey: app.pem });
  } finally {
    clearTimeout(timeout);
    local.server.closeAllConnections();
    await new Promise((resolve) => local.server.close(resolve));
  }
}

export async function main(args = process.argv.slice(2)) {
  const flags = parseFlags(args, { "--app-id": "value", "--installation-id": "value", "--private-key-file": "value", "--manifest": "boolean", "--port": "value", "--apply": "boolean", "--no-open": "boolean", "--rotate-github": "boolean", "--rotate-job-secret": "boolean", "--import-job-secret-file": "value", "--help": "boolean" });
  if (flags["--help"]) {
    console.log("node scripts/admin-connect-github.mjs --manifest [--apply]\nOr --app-id <number> --private-key-file <app.pem> [--installation-id <number>] [--apply]\nRerun with --apply to reuse the encrypted checkpoint. Credential replacement needs --rotate-github.");
    return;
  }
  if (flags["--manifest"] && (flags["--app-id"] || flags["--private-key-file"] || flags["--installation-id"])) throw new Error("Choose the manifest flow or an existing GitHub App.");
  const state = await loadState();
  const remote = flags["--apply"] ? await preflight() : null;
  if (remote) ensureProviderOverwrite(state, remote, "github", flags["--rotate-github"]);
  const newInput = flags["--manifest"] || flags["--app-id"] || flags["--private-key-file"] || flags["--installation-id"];
  if (state.github && newInput && !flags["--rotate-github"]) throw new Error("A GitHub App is already stored. Rerun without app inputs to reuse it, or add --rotate-github.");
  if (!state.github || flags["--rotate-github"]) {
    let credentials;
    if (flags["--manifest"]) {
      credentials = await createFromManifest({ open: !flags["--no-open"], pending: state.pendingManifest, port: flags["--port"] ? Number(flags["--port"]) : 0, onPending: async (handshake) => { state.pendingManifest = handshake; await saveState(state); } });
      // Preserve the newly issued private key before waiting for installation.
      state.github = credentials;
      delete state.pendingManifest;
      await saveState(state);
      state.github = await verifyGitHub(credentials, { waitForInstallation: true, open: !flags["--no-open"] });
    } else {
      if (!flags["--app-id"] || !flags["--private-key-file"]) throw new Error("Provide --manifest or the existing --app-id and --private-key-file.");
      const privateKey = await readFile(path.resolve(flags["--private-key-file"]), "utf8");
      state.github = await verifyGitHub(validateGitHubCredentials({ appId: flags["--app-id"], installationId: flags["--installation-id"], privateKey }));
    }
    await saveState(state);
  } else {
    state.github = { ...state.github, ...await verifyGitHub(state.github, { waitForInstallation: !state.github.installationId, open: !flags["--no-open"] }) };
    await saveState(state);
  }
  console.log("GitHub App and token restricted to aleatur/aleaturweb verified.");
  if (!flags["--apply"]) { console.log("Credentials are stored locally with Windows CurrentUser DPAPI. Rerun with --apply to configure production."); return; }
  const currentRemote = await preflight();
  ensureProviderOverwrite(state, currentRemote, "github", flags["--rotate-github"]);
  const jobSecret = await ensureJobSecret(state, remote, { rotate: flags["--rotate-job-secret"], importFile: flags["--import-job-secret-file"] });
  state.github.installationAuthorized = true;
  await saveState(state);
  await installSecrets({ ALEATUR_GITHUB_APP_ID: state.github.appId, ALEATUR_GITHUB_INSTALLATION_ID: state.github.installationId, ALEATUR_GITHUB_APP_PRIVATE_KEY: state.github.privateKey, ALEATUR_JOB_SECRET: jobSecret, ADMIN_ORIGIN: target.origin }, { remote: currentRemote, vercelOnly: ["ALEATUR_GITHUB_INSTALLATION_ID"] });
}

if (isMain(import.meta.url)) (process.argv.includes("--help") ? main() : withProvisioningLock(() => main())).catch((error) => { console.error(error.message); process.exitCode = 1; });
