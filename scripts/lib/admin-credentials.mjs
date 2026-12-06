import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, open, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const target = Object.freeze({ scope: "aleatur", project: "aleatur", repository: "aleatur/aleaturweb", origin: "https://admin.aleaturperfumes.com.ar" });
const previousTarget = { ...target, origin: "https://aleatur.vercel.app" };
export const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));

export function normalizeCheckpoint(state) {
  const selected = JSON.stringify(state?.target);
  if (state?.schema !== 1 || ![JSON.stringify(target), JSON.stringify(previousTarget)].includes(selected)) throw new Error("The saved credential target differs from Aleatur production.");
  return { ...state, target: { ...target } };
}

export function parseFlags(args, allowed) {
  const result = {};
  for (let index = 0; index < args.length; index++) {
    const flag = args[index];
    if (!Object.hasOwn(allowed, flag) || Object.hasOwn(result, flag)) throw new Error(`Unknown or repeated option ${flag}`);
    if (allowed[flag] === "boolean") result[flag] = true;
    else {
      const value = args[++index];
      if (!value || value.startsWith("--")) throw new Error(`Provide a value for ${flag}`);
      result[flag] = value;
    }
  }
  return result;
}

export function execute(command, args, { input = "", allowFailure = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: repositoryRoot, shell: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], env: process.env });
    const stdout = [], stderr = [];
    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.on("error", () => reject(new Error(`Could not start ${command}. Check its installation.`)));
    child.on("close", (code) => {
      // CLI diagnostics may contain the secret that was sent on stdin.
      if (code !== 0 && !allowFailure) reject(new Error(`${command} failed with exit code ${code}. No credential values were printed.`));
      else resolve({ code, stdout: Buffer.concat(stdout).toString("utf8"), stderr: Buffer.concat(stderr).toString("utf8") });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

export const vercel = (args, options) => execute(process.platform === "win32" ? "volta.exe" : "vercel", process.platform === "win32" ? ["run", "vercel", ...args] : args, options);
export const gh = (args, options) => execute(process.platform === "win32" ? "gh.exe" : "gh", args, options);

export function stateFile() {
  if (process.platform !== "win32" || !process.env.LOCALAPPDATA) throw new Error("This provisioning helper stores credentials with Windows CurrentUser DPAPI. Run it on the configured Windows workstation.");
  return path.join(process.env.LOCALAPPDATA, "Aleatur", "AdminCredentials", "production.dpapi");
}

async function dpapi(value, protect) {
  const method = protect ? "Protect" : "Unprotect";
  const script = `Add-Type -AssemblyName System.Security; $inputBytes=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $outputBytes=[Security.Cryptography.ProtectedData]::${method}($inputBytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($outputBytes))`;
  const result = await execute("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { input: Buffer.from(value).toString("base64") });
  return Buffer.from(result.stdout.trim(), "base64");
}

export async function loadState() {
  try {
    const decrypted = await dpapi(await readFile(stateFile()), false);
    let state;
    try { state = JSON.parse(decrypted.toString("utf8")); }
    catch { throw new Error("The encrypted credential checkpoint could not be decoded."); }
    return normalizeCheckpoint(state);
  } catch (error) {
    if (error.code === "ENOENT") return { schema: 1, target: { ...target } };
    throw error;
  }
}

export async function withProvisioningLock(action) {
  const file = `${stateFile()}.lock`;
  await mkdir(path.dirname(file), { recursive: true });
  let handle;
  try { handle = await open(file, "wx", 0o600); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    let previous;
    try { previous = JSON.parse(await readFile(file, "utf8")); } catch { throw new Error("The provisioning lock is unreadable. Inspect the local checkpoint directory before retrying."); }
    if (!Number.isInteger(previous.pid) || previous.pid < 1) throw new Error("The provisioning lock is invalid.");
    try { process.kill(previous.pid, 0); throw new Error("Another Aleatur credential helper is running. Finish that setup first."); }
    catch (failure) { if (failure.code !== "ESRCH") throw failure; }
    await unlink(file);
    handle = await open(file, "wx", 0o600);
  }
  try {
    await handle.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
    return await action();
  }
  finally { await handle.close(); await unlink(file); }
}

export async function saveState(state) {
  const file = stateFile();
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomBytes(8).toString("hex")}.tmp`;
  await writeFile(temporary, await dpapi(Buffer.from(JSON.stringify(state)), true), { mode: 0o600, flag: "wx" });
  await rename(temporary, file);
}

export async function preflight() {
  await vercel(["whoami", "--non-interactive", "--no-color"]);
  await vercel(["project", "inspect", target.project, "--scope", target.scope, "--non-interactive", "--no-color"]);
  const repository = await gh(["repo", "view", target.repository, "--json", "viewerPermission,nameWithOwner"]);
  const info = JSON.parse(repository.stdout);
  if (info.nameWithOwner?.toLowerCase() !== target.repository || !["ADMIN", "MAINTAIN", "WRITE"].includes(info.viewerPermission)) throw new Error("The GitHub CLI account cannot configure the Aleatur repository.");
  // GitHub writes below need repository secret administration in addition to code access.
  const [vercelNames, githubNames] = await Promise.all([
    vercel(["env", "ls", "production", "--project", target.project, "--scope", target.scope, "--format", "json", "--non-interactive", "--no-color"]),
    gh(["secret", "list", "--repo", target.repository, "--json", "name"]),
  ]);
  const environments = JSON.parse(vercelNames.stdout);
  const entries = Array.isArray(environments) ? environments : environments.envs ?? environments.environmentVariables;
  if (!Array.isArray(entries)) throw new Error("Unrecognized Vercel environment metadata.");
  const actions = JSON.parse(githubNames.stdout);
  return { vercelNames: new Set(entries.map((entry) => entry.key ?? entry.name)), githubNames: new Set(actions.map((entry) => entry.name)) };
}

export async function ensureJobSecret(state, remote, { rotate = false, importFile } = {}) {
  if (importFile) {
    const secret = (await readFile(path.resolve(importFile), "utf8")).trim();
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(secret)) throw new Error("The job credential file must contain a 32-byte or longer base64url value.");
    if (state.jobSecret && state.jobSecret !== secret && !rotate) throw new Error("A different job credential is already stored. Use --rotate-job-secret for an explicit replacement.");
    state.jobSecret = secret;
  } else if (rotate || !state.jobSecret) {
    if (!rotate && (remote.vercelNames.has("ALEATUR_JOB_SECRET") || remote.githubNames.has("ALEATUR_JOB_SECRET"))) {
      throw new Error("A remote job credential already exists and its local checkpoint is missing. Restore the checkpoint or use --import-job-secret-file. Explicit rotation is available with --rotate-job-secret.");
    }
    state.jobSecret = randomBytes(48).toString("base64url");
  }
  await saveState(state);
  return state.jobSecret;
}

export function ensureProviderOverwrite(state, remote, provider, rotate) {
  const names = provider === "google" ? ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"] : ["ALEATUR_GITHUB_APP_ID", "ALEATUR_GITHUB_INSTALLATION_ID", "ALEATUR_GITHUB_APP_PRIVATE_KEY"];
  if (!state[provider]?.installationAuthorized && !rotate && names.some((name) => remote.vercelNames.has(name) || remote.githubNames.has(name))) {
    throw new Error(`Existing ${provider} credentials were found without a local checkpoint. Restore the checkpoint or use --rotate-${provider} for an explicit replacement.`);
  }
}

export function credentialCommands(name) {
  if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw new Error("Invalid credential name.");
  return {
    vercel: ["env", "add", name, "production", "--project", target.project, "--scope", target.scope, ...(name === "ADMIN_ORIGIN" ? ["--no-sensitive"] : ["--sensitive"]), "--force", "--yes", "--non-interactive", "--no-color"],
    github: ["secret", "set", name, "--repo", target.repository],
  };
}

export async function installSecrets(values, { remote, vercelOnly = [] } = {}) {
  for (const [name, value] of Object.entries(values)) {
    if (typeof value !== "string" || !value) throw new Error("Invalid credential entry.");
    const commands = credentialCommands(name);
    if (name !== "ADMIN_ORIGIN" || !remote?.vercelNames.has(name)) await vercel(commands.vercel, { input: value });
    if (!vercelOnly.includes(name) && (name !== "ADMIN_ORIGIN" || !remote?.githubNames.has(name))) await gh(commands.github, { input: value });
    console.log(`Configured ${name}${vercelOnly.includes(name) ? " in Vercel production" : " in Vercel production and GitHub Actions"}${name === "ADMIN_ORIGIN" ? "; existing origin entries were preserved" : ""}.`);
  }
}

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

export async function listenLoopback({ hostname = "127.0.0.1", port = 0, handler }) {
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const address = server.address();
    const host = hostname.includes(":") ? `[${hostname}]` : hostname;
    const expectedHost = `${host}:${address.port}`;
    if (req.headers.host !== expectedHost || req.method !== "GET") { res.writeHead(400).end("Invalid local request"); return; }
    Promise.resolve(handler(req, res, `http://${expectedHost}`)).catch(() => res.writeHead(500).end("The local setup could not finish. Return to the terminal."));
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, hostname, resolve); });
  const host = hostname.includes(":") ? `[${hostname}]` : hostname;
  return { server, origin: `http://${host}:${server.address().port}` };
}

export async function openBrowser(url) {
  if (process.platform === "win32") await execute("rundll32.exe", ["url.dll,FileProtocolHandler", url]);
  else console.log(`Open ${url} in your browser.`);
}

export function isMain(metaUrl) {
  return process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(metaUrl);
}
