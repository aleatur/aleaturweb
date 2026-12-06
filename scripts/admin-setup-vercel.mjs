import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gh, loadState, saveState, target, withProvisioningLock } from "./lib/admin-credentials.mjs";

const scope = "aleatur";
const projectName = "aleatur";
const ownerUsername = "perfumeriaaleatur-2897";
const productionOrigin = target.origin;
const appSlug = "aleatur-admin";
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

async function api(endpoint, { body, optional = false, scoped = true } = {}) {
  const args = ["api", endpoint, "--raw"];
  if (scoped) args.push("--scope", scope);
  if (body !== undefined) args.push("-X", "POST", "--input", "-");
  const response = await cli(args, body === undefined ? undefined : JSON.stringify(body), optional);
  if (response.code !== 0) return null;
  try { return JSON.parse(response.stdout); }
  catch { throw new Error(`La API de Vercel devolvió una respuesta inesperada para ${endpoint}.`); }
}

function appFrom(response) {
  const app = response?.app ?? response;
  return app?.clientId ? app : null;
}

export function callbackConfigured(app, projectId, verifiedDomain) {
  if (app?.redirectUris?.includes(productionCallback)) return true;
  const projectAllowed = app?.projectRedirectUris?.some((entry) => entry.projectId === projectId && entry.path === "/api/admin/callback");
  return Boolean(projectAllowed && verifiedDomain?.name === new URL(productionOrigin).hostname && verifiedDomain.verified === true);
}

export async function setupVercel({ apply = false, migrateOrigin = false } = {}) {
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
  const domain = app?.projectRedirectUris?.some((entry) => entry.projectId === project.id && entry.path === "/api/admin/callback")
    ? await api(`/v9/projects/${project.id}/domains/${new URL(productionOrigin).hostname}`, { optional: true })
    : null;
  const hasCallback = callbackConfigured(app, project.id, domain);
  console.log(`Cuenta verificada: ${user.username}. Destino: ${scope}/${project.name}.`);
  console.log(`OAuth: ${app ? "aplicación existente" : "registro pendiente"}. Variables de producción existentes: ${["DATABASE_URL", "ADMIN_ORIGIN", "VERCEL_APP_CLIENT_ID", "VERCEL_APP_CLIENT_SECRET", "ALEATUR_ADMIN_OWNER_SUB", "ALEATUR_ADMIN_OWNER_ACCOUNT_ID"].filter((key) => existing.has(key)).join(", ") || "ninguna"}.`);
  if (migrateOrigin && !hasCallback) {
    throw new Error(`Registrá ${productionCallback} en la aplicación Aleatur Admin existente antes de migrar su dominio.`);
  }
  if (!apply) {
    console.log(migrateOrigin
      ? `Preflight completado. --apply --migrate-origin actualizará ADMIN_ORIGIN en Vercel y Actions a ${productionOrigin}.`
      : "Preflight completado. Ejecutá con --apply para registrar el ingreso y agregar únicamente las variables faltantes.");
    return;
  }
  if (migrateOrigin) {
    const repo = JSON.parse((await gh(["repo", "view", target.repository, "--json", "nameWithOwner,viewerPermission"])).stdout);
    if (repo.nameWithOwner?.toLowerCase() !== target.repository || !["ADMIN", "MAINTAIN", "WRITE"].includes(repo.viewerPermission)) throw new Error("La cuenta de GitHub no tiene acceso al repositorio de Aleatur.");
    await withProvisioningLock(async () => {
      const checkpoint = await loadState();
      await cli(["env", "add", "ADMIN_ORIGIN", "production", "--project", project.id, "--scope", scope, "--yes", "--force", "--no-sensitive"], productionOrigin);
      await gh(["secret", "set", "ADMIN_ORIGIN", "--repo", target.repository], { input: productionOrigin });
      await saveState(checkpoint);
    });
    console.log(`ADMIN_ORIGIN actualizado en Vercel Production y GitHub Actions: ${productionOrigin}. Desplegá main para activar el dominio.`);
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
      redirectUris: [productionCallback],
    } }));
    if (!app) throw new Error("No se pudo registrar la aplicación de ingreso de Aleatur.");
    console.log("Aplicación de Vercel registrada.");
  } else {
    if (!hasCallback) {
      throw new Error("La aplicación existente tiene callbacks diferentes. Revisá Aleatur Admin en Settings > Apps antes de continuar.");
    }
    if (process.env.VERCEL_APP_CLIENT_ID && process.env.VERCEL_APP_CLIENT_ID !== app.clientId) {
      throw new Error("El client ID configurado difiere de la aplicación Aleatur Admin. Revisá las variables del proyecto.");
    }
  }
  if (!existing.has("VERCEL_APP_CLIENT_SECRET")) {
    const secret = await api(`/oauth-apps/${app.clientId}/secret?clientId=${encodeURIComponent(app.clientId)}`, { body: {} });
    const clientSecret = secret?.clientSecret;
    if (!clientSecret) throw new Error("Vercel no entregó el secreto de la aplicación. Configuralo desde Settings > Apps.");
    await setMissing("VERCEL_APP_CLIENT_SECRET", clientSecret, true);
  }
  await setMissing("ADMIN_ORIGIN", productionOrigin);
  await setMissing("VERCEL_APP_CLIENT_ID", app.clientId);
  await setMissing("ALEATUR_ADMIN_OWNER_ACCOUNT_ID", user.id);
  if (!existing.has("DATABASE_URL")) console.log("Falta conectar PostgreSQL privado al proyecto para habilitar las sesiones.");
  console.log("Configuración de ingreso terminada. El login productivo verificará el JWT y lo vinculará al ID inmutable de la cuenta propietaria.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some((argument) => !["--apply", "--migrate-origin"].includes(argument))) {
    console.error("Uso: node scripts/admin-setup-vercel.mjs [--apply] [--migrate-origin]");
    process.exitCode = 1;
  } else {
    setupVercel({ apply: args.includes("--apply"), migrateOrigin: args.includes("--migrate-origin") }).catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}
