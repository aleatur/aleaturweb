import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createRemoteJWKSet, jwtVerify } from "jose";

const scope = "aleatur";
const projectName = "aleatur";
const ownerUsername = "perfumeriaaleatur-2897";
const productionOrigin = "https://aleatur.vercel.app";
const appSlug = "aleatur-admin";
const localOrigin = "http://127.0.0.1:56201";
const localCallback = `${localOrigin}/vercel-callback`;
const productionCallback = `${productionOrigin}/api/admin/callback`;
const expectedCli = "59.5.0";

function cli(args, input, optional = false) {
  return new Promise((resolve, reject) => {
    const command = process.platform === "win32" ? "volta.exe" : "volta";
    const child = spawn(command, ["run", "vercel", ...args, "--no-color", "--non-interactive"], {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: { ...process.env, CI: "1" },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      timeout: 60000,
    });
    let stdout = "", stderr = "";
    child.stdout.on("data", (part) => { stdout += part; });
    child.stderr.on("data", (part) => { stderr += part; });
    child.on("error", () => reject(new Error("No se pudo ejecutar la CLI de Vercel mediante Volta.")));
    child.on("close", (code) => {
      if (code !== 0 && !optional) reject(new Error(`Vercel rechazó la operación ${args[0]} ${args[1] ?? ""}. Revisá acceso, configuración y versión de CLI.`));
      else resolve({ code, stdout, stderr });
    });
    child.stdin.end(input);
  });
}

async function api(endpoint, { body, optional = false, scoped = true, method } = {}) {
  const args = ["api", endpoint, "--raw"];
  if (scoped) args.push("--scope", scope);
  if (body !== undefined) args.push("-X", method ?? "POST", "--input", "-");
  else if (method) args.push("-X", method);
  if (method === "DELETE") args.push("--dangerously-skip-permissions");
  const response = await cli(args, body === undefined ? undefined : JSON.stringify(body), optional);
  if (response.code !== 0) return null;
  if (!response.stdout.trim() && method === "DELETE") return {};
  try { return JSON.parse(response.stdout); }
  catch { throw new Error(`La API de Vercel devolvió una respuesta inesperada para ${endpoint}.`); }
}

function appFrom(response) {
  const app = response?.app ?? response;
  return app?.clientId ? app : null;
}

async function verifiedOwner(clientId, clientSecret, user) {
  const state = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const login = new URL("https://vercel.com/oauth/authorize");
  login.search = new URLSearchParams({
    client_id: clientId, redirect_uri: localCallback, response_type: "code", scope: "openid profile",
    state, nonce, code_challenge: challenge, code_challenge_method: "S256", prompt: "login",
  }).toString();
  let server;
  const result = new Promise((resolve, reject) => {
    server = createServer(async (req, res) => {
      const url = new URL(req.url, localOrigin);
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Referrer-Policy", "no-referrer");
      if (url.pathname === "/start") {
        res.writeHead(302, { Location: login.href });
        res.end();
        return;
      }
      if (url.pathname !== "/vercel-callback") { res.writeHead(404); res.end(); return; }
      try {
        if (url.searchParams.get("state") !== state || url.searchParams.getAll("state").length !== 1 || url.searchParams.getAll("code").length !== 1) {
          throw new Error("La validación del consentimiento local falló.");
        }
        const response = await fetch("https://api.vercel.com/login/oauth/token", {
          method: "POST",
          body: new URLSearchParams({ grant_type: "authorization_code", client_id: clientId, client_secret: clientSecret,
            code: url.searchParams.get("code"), code_verifier: verifier, redirect_uri: localCallback }),
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error("Vercel rechazó el consentimiento local.");
        const tokens = await response.json();
        const { payload } = await jwtVerify(tokens.id_token, createRemoteJWKSet(new URL("https://vercel.com/.well-known/jwks")), {
          issuer: "https://vercel.com", audience: clientId, algorithms: ["RS256"], maxTokenAge: "10m",
          requiredClaims: ["sub", "nonce", "exp", "iat"], clockTolerance: 5,
        });
        if (payload.nonce !== nonce || typeof payload.sub !== "string" || !/^[A-Za-z0-9:_-]{3,200}$/.test(payload.sub)) {
          throw new Error("La identidad devuelta por Vercel es inválida.");
        }
        let sameAccount = payload.sub === user.id;
        if (!sameAccount && typeof tokens.access_token === "string") {
          const userResponse = await fetch("https://api.vercel.com/v2/user", {
            headers: { Authorization: `Bearer ${tokens.access_token}` }, signal: AbortSignal.timeout(15000),
          });
          const currentUser = userResponse.ok ? await userResponse.json() : null;
          sameAccount = currentUser?.user?.id === user.id;
        }
        if (!sameAccount) throw new Error("La cuenta autorizada en el navegador difiere de la cuenta verificada en la CLI.");
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end("Cuenta de Aleatur verificada. Podés cerrar esta pestaña.");
        resolve(payload.sub);
      } catch (error) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("No se pudo verificar la cuenta. Volvé a la terminal para revisar el resultado.");
        reject(error);
      }
    });
    server.once("error", () => reject(new Error("El puerto local 56201 está ocupado. Cerrá la otra ejecución y reintentá.")));
    server.listen(56201, "127.0.0.1", () => {
      console.log(`Abrí ${localOrigin}/start y autorizá la cuenta ${user.username}. El consentimiento identifica al propietario del panel.`);
    });
  });
  const timer = setTimeout(() => { server.close(); server.closeAllConnections(); }, 10 * 60 * 1000);
  timer.unref();
  try {
    return await Promise.race([result, new Promise((_, reject) => server.once("close", () => reject(new Error("El consentimiento local venció. Volvé a ejecutar el asistente."))))]);
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
}

export async function setupVercel({ apply = false, verifyOwner = false } = {}) {
  const version = await cli(["--version"]);
  if (!new RegExp(`\\b${expectedCli.replaceAll(".", "\\.")}\\b`).test(`${version.stdout}\n${version.stderr}`)) {
    throw new Error(`Este asistente requiere Vercel CLI ${expectedCli}. Revisá los contratos antes de usar otra versión.`);
  }
  const account = await api("/v2/user", { scoped: false });
  const user = account?.user;
  if (!user?.id || !user.username) throw new Error("Iniciá sesión con la cuenta de la perfumería mediante vercel login.");
  if (user.username !== ownerUsername) throw new Error(`La cuenta de la CLI debe ser ${ownerUsername} para configurar al propietario de Aleatur.`);
  const teamResponse = await api("/v2/teams", { scoped: false });
  const team = teamResponse?.teams?.find((entry) => entry.slug === scope);
  if (!team?.id) throw new Error("La cuenta de la CLI no tiene acceso al equipo aleatur.");
  const project = await api(`/v9/projects/${projectName}`);
  if (project?.name !== projectName || project.accountId !== team.id || project.link?.type !== "github" || project.link?.org !== "aleatur" || project.link?.repo !== "aleaturweb") {
    throw new Error("El proyecto no coincide con aleatur/aleaturweb en el equipo aleatur.");
  }
  const variables = await api(`/v10/projects/${project.id}/env`);
  if (!Array.isArray(variables?.envs)) throw new Error("No se pudo verificar el inventario de variables del proyecto.");
  const productionVariables = (variables?.envs ?? []).filter((entry) => entry.target?.includes("production"));
  const existing = new Set(productionVariables.map((entry) => entry.key));
  const appResponse = await api(`/oauth-apps/${appSlug}`, { optional: true });
  let app = appFrom(appResponse);
  console.log(`Cuenta verificada: ${user.username}. Destino: ${scope}/${project.name}.`);
  console.log(`OAuth: ${app ? "aplicación existente" : "registro pendiente"}. Variables de producción existentes: ${["DATABASE_URL", "ADMIN_ORIGIN", "VERCEL_APP_CLIENT_ID", "VERCEL_APP_CLIENT_SECRET", "ALEATUR_ADMIN_OWNER_SUB", "ALEATUR_ADMIN_OWNER_ACCOUNT_ID"].filter((key) => existing.has(key)).join(", ") || "ninguna"}.`);
  if (!apply) {
    console.log("Preflight completado. Ejecutá con --apply para registrar el ingreso y agregar únicamente las variables faltantes.");
    return;
  }
  const setMissing = async (key, value, sensitive = false) => {
    if (existing.has(key)) { console.log(`Se conserva ${key}.`); return; }
    const args = ["env", "add", key, "production", "--project", project.id, "--scope", scope, "--yes", sensitive ? "--sensitive" : "--no-sensitive"];
    await cli(args, value);
    existing.add(key);
    console.log(`Configurada ${key}.`);
  };
  if (!app) {
    app = appFrom(await api("/oauth-apps", { body: {
      name: "Aleatur Admin", slug: appSlug, scopes: ["profile"],
      redirectUris: [localCallback, productionCallback],
      projectRedirectUris: [{ projectId: project.id, path: "/api/admin/callback" }],
    } }));
    if (!app) throw new Error("No se pudo registrar la aplicación de ingreso de Aleatur.");
    console.log("Aplicación de Vercel registrada.");
  } else {
    const redirects = app.redirectUris ?? [];
    if (!redirects.includes(localCallback) || !redirects.includes(productionCallback)) {
      throw new Error("La aplicación existente tiene callbacks diferentes. Revisá Aleatur Admin en Settings > Apps antes de continuar.");
    }
    if (process.env.VERCEL_APP_CLIENT_ID && process.env.VERCEL_APP_CLIENT_ID !== app.clientId) {
      throw new Error("El client ID configurado difiere de la aplicación Aleatur Admin. Revisá las variables del proyecto.");
    }
  }
  let clientSecret = process.env.VERCEL_APP_CLIENT_SECRET;
  if (!existing.has("VERCEL_APP_CLIENT_SECRET")) {
    const secret = await api(`/oauth-apps/${app.clientId}/secret?clientId=${encodeURIComponent(app.clientId)}`, { body: {} });
    clientSecret = secret?.clientSecret;
    if (!clientSecret) throw new Error("Vercel no entregó el secreto de la aplicación. Configuralo desde Settings > Apps.");
    await setMissing("VERCEL_APP_CLIENT_SECRET", clientSecret, true);
  }
  await setMissing("ADMIN_ORIGIN", productionOrigin);
  await setMissing("VERCEL_APP_CLIENT_ID", app.clientId);
  await setMissing("ALEATUR_ADMIN_OWNER_ACCOUNT_ID", user.id);
  if (verifyOwner && !existing.has("ALEATUR_ADMIN_OWNER_SUB")) {
    let temporarySecret;
    if (!clientSecret) {
      const originalSecrets = new Set((app.clientSecrets ?? []).map((secret) => secret.id));
      const secret = await api(`/oauth-apps/${app.clientId}/secret?clientId=${encodeURIComponent(app.clientId)}`, { body: {} });
      clientSecret = secret?.clientSecret;
      if (!clientSecret) throw new Error("No se pudo crear el secreto temporal de verificación. Revisá los secretos existentes en Settings > Apps.");
      const currentApp = appFrom(await api(`/oauth-apps/${appSlug}`));
      const added = currentApp?.clientSecrets?.filter((entry) => !originalSecrets.has(entry.id));
      if (added?.length !== 1) throw new Error("No se pudo identificar el secreto temporal. Revisá Settings > Apps antes de reintentar.");
      temporarySecret = added[0].id;
      console.log("Secreto temporal creado para verificar al propietario. El secreto productivo se conserva.");
    }
    try {
      const owner = await verifiedOwner(app.clientId, clientSecret, user);
      await setMissing("ALEATUR_ADMIN_OWNER_SUB", owner);
      console.log("La identidad firmada del propietario quedó configurada.");
    } finally {
      if (temporarySecret) {
        const result = await api(`/oauth-apps/${app.clientId}/secret/${encodeURIComponent(temporarySecret)}?clientId=${encodeURIComponent(app.clientId)}`, { method: "DELETE", optional: true });
        const currentApp = appFrom(await api(`/oauth-apps/${appSlug}`));
        if (currentApp?.clientSecrets?.some((entry) => entry.id === temporarySecret)) {
          console.log(`Revocá el secreto temporal ${temporarySecret} en Settings > Apps > Aleatur Admin. La API no confirmó su eliminación.`);
        } else if (currentApp && result !== null) console.log("Secreto temporal de verificación revocado.");
      }
    }
  }
  if (!existing.has("DATABASE_URL")) console.log("Falta conectar PostgreSQL privado al proyecto para habilitar las sesiones.");
  console.log("Configuración de ingreso terminada. El login productivo verificará el JWT y lo vinculará al ID inmutable de la cuenta propietaria.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some((argument) => !["--apply", "--verify-owner-sub"].includes(argument))) {
    console.error("Uso: node scripts/admin-setup-vercel.mjs [--apply] [--verify-owner-sub]");
    process.exitCode = 1;
  } else {
    setupVercel({ apply: args.includes("--apply"), verifyOwner: args.includes("--verify-owner-sub") }).catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}
