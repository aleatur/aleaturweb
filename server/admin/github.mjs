import { createPrivateKey, sign } from "node:crypto";

const repository = "aleatur/aleaturweb";
const apiOrigin = "https://api.github.com";
const releasePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let installationToken;

function required(name) {
  const value = process.env[name];
  if (!value) throw Object.assign(new Error(`Falta configurar ${name}.`), { status: 503 });
  return value;
}

export function githubAppJwt({ appId, privateKey, now = Math.floor(Date.now() / 1000) }) {
  if (!/^\d+$/.test(String(appId))) throw new Error("Invalid GitHub App ID");
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ iat: now - 30, exp: now + 540, iss: String(appId) })).toString("base64url");
  const message = `${header}.${payload}`;
  const key = createPrivateKey(privateKey.replaceAll("\\n", "\n"));
  return `${message}.${sign("RSA-SHA256", Buffer.from(message), key).toString("base64url")}`;
}

async function github(path, token, options = {}) {
  const response = await fetch(`${apiOrigin}${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...options.headers,
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    throw Object.assign(new Error(`GitHub rechazó la operación (${response.status}).`), { status: 502 });
  }
  return response.status === 204 ? null : response.json();
}

export async function githubInstallationToken() {
  if (installationToken && installationToken.expires > Date.now() + 60000) return installationToken.value;
  const installationId = required("ALEATUR_GITHUB_INSTALLATION_ID");
  if (!/^\d+$/.test(installationId)) throw new Error("Invalid GitHub installation ID");
  const jwt = githubAppJwt({ appId: required("ALEATUR_GITHUB_APP_ID"), privateKey: required("ALEATUR_GITHUB_APP_PRIVATE_KEY") });
  const data = await github(`/app/installations/${installationId}/access_tokens`, jwt, {
    method: "POST",
    body: JSON.stringify({ repositories: ["aleaturweb"], permissions: { actions: "write", contents: "write" } }),
  });
  if (!data.token || !Number.isFinite(Date.parse(data.expires_at))) throw new Error("Invalid installation token response");
  installationToken = { value: data.token, expires: Date.parse(data.expires_at) };
  return installationToken.value;
}

export async function getMainCommit() {
  const data = await github(`/repos/${repository}/git/ref/heads/main`, await githubInstallationToken());
  if (!/^[a-f0-9]{40}$/.test(data.object?.sha)) throw new Error("Invalid main revision");
  return data.object.sha;
}

export async function readPreviewImage({ id, path, revision }) {
  if (typeof id !== "string" || id.length !== 8 || !/^ALE-[0-9]{4}$/.test(id) || typeof revision !== "string" || revision.length !== 40 || !/^[a-f0-9]{40}$/.test(revision)
    || typeof path !== "string" || !path.endsWith(".webp") || !(path === `public/products/${id}.webp` || new RegExp(`^public/products/gallery/${id}-[1-9][0-9]{0,3}\\.webp$`).test(path))) {
    throw Object.assign(new Error("La ruta de la foto aprobada es inválida."), { status: 400 });
  }
  const data = await github(`/repos/${repository}/contents/${path}?ref=${revision}`, await githubInstallationToken());
  if (data.type !== "file" || data.path !== path || data.encoding !== "base64" || !Number.isSafeInteger(data.size) || data.size < 12 || data.size > 1024 * 1024
    || typeof data.content !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(data.content.replace(/\s/g, ""))) {
    throw Object.assign(new Error("GitHub no devolvió una foto aprobada válida."), { status: 502 });
  }
  const bytes = Buffer.from(data.content, "base64");
  if (bytes.length !== data.size || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") {
    throw Object.assign(new Error("GitHub no devolvió una imagen WebP válida."), { status: 502 });
  }
  return bytes;
}

export async function dispatchRelease(id) {
  if (typeof id !== "string" || id.length !== 36 || !releasePattern.test(id)) throw Object.assign(new Error("Publicación inválida."), { status: 400 });
  await github(`/repos/${repository}/actions/workflows/admin-publish.yml/dispatches`, await githubInstallationToken(), {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs: { release_id: id } }),
  });
  return { workflow: "admin-publish.yml", id };
}
