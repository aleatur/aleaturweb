import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import test from "node:test";
import { authorizationUrl, callbackSettings, googleClient, verifyGoogle } from "../scripts/admin-connect-google.mjs";
import { appManifest, validateGitHubCredentials } from "../scripts/admin-connect-github.mjs";
import { credentialCommands, ensureProviderOverwrite, normalizeCheckpoint, parseFlags, target } from "../scripts/lib/admin-credentials.mjs";
import { GOOGLE_RESOURCES } from "../server/admin/google.mjs";
import { callbackConfigured } from "../scripts/admin-setup-vercel.mjs";

const client = { client_id: "123-test.apps.googleusercontent.com", client_secret: "private-client-value", redirect_uris: ["http://127.0.0.1:53682/oauth2/callback"] };

test("Google setup accepts Desktop and registered Web callbacks and keeps the client secret out of authorization URLs", () => {
  const desktop = googleClient({ installed: client });
  const web = googleClient({ web: client });
  assert.deepEqual(callbackSettings(desktop), { hostname: "127.0.0.1", port: 0, pathname: "/oauth2/callback" });
  assert.deepEqual(callbackSettings(web), { hostname: "127.0.0.1", port: 53682, pathname: "/oauth2/callback" });
  for (const unsafe of ["https://example.com/oauth2/callback", "http://127.0.0.1:53682/oauth2/callback?code=value", "http://user:password@127.0.0.1:53682/oauth2/callback"]) assert.throws(() => callbackSettings(web, unsafe));
  assert.throws(() => callbackSettings(web, "http://127.0.0.1:53683/oauth2/callback"), /authorized/);
  const url = new URL(authorizationUrl({ clientId: desktop.clientId, redirectUri: "http://127.0.0.1:53682/oauth2/callback", state: "random-state", verifier: "test-verifier" }));
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("state"), "random-state");
  assert.ok(!url.href.includes(client.client_secret));
});

test("Google verification checks refresh, writable master and writable folders with sanitized errors", async () => {
  const original = globalThis.fetch;
  const credentials = { clientId: client.client_id, clientSecret: client.client_secret, refreshToken: "private-refresh-value" };
  let readOnly = false;
  globalThis.fetch = async (url, options) => {
    if (url === "https://oauth2.googleapis.com/token") {
      assert.equal(options.body.get("refresh_token"), credentials.refreshToken);
      return Response.json({ access_token: "short-lived-value" });
    }
    assert.equal(options.headers.Authorization, "Bearer short-lived-value");
    if (url.includes("/drive/v3/about")) return Response.json({ user: { emailAddress: "perfumery@example.test" } });
    if (url.startsWith("https://sheets.googleapis.com/")) return Response.json({ spreadsheetId: GOOGLE_RESOURCES.spreadsheetId, sheets: [{ properties: { title: "Web" } }, { properties: { title: "Catálogo" } }] });
    if (url.includes(GOOGLE_RESOURCES.spreadsheetId)) return Response.json({ id: GOOGLE_RESOURCES.spreadsheetId, capabilities: { canEdit: !readOnly } });
    return Response.json({ mimeType: "application/vnd.google-apps.folder", capabilities: { canAddChildren: true, canEdit: true } });
  };
  try {
    assert.deepEqual(await verifyGoogle(credentials), { accountEmail: "perfumery@example.test" });
    await assert.rejects(verifyGoogle(credentials, { expectedAccount: "another@example.test" }), /authorized Google account differs/);
    readOnly = true;
    await assert.rejects(verifyGoogle(credentials), /editing access to the master/);
    globalThis.fetch = async () => Response.json({ error: credentials.refreshToken }, { status: 400 });
    await assert.rejects(verifyGoogle(credentials), (error) => !error.message.includes(credentials.refreshToken) && /HTTP 400/.test(error.message));
  } finally { globalThis.fetch = original; }
});

test("GitHub manifest requests the intended repository capabilities and PEM input must be RSA", () => {
  const manifest = appManifest(target.origin, "http://127.0.0.1:53681/github/callback");
  assert.equal(manifest.public, false);
  assert.equal(manifest.hook_attributes.active, false);
  assert.deepEqual(manifest.default_permissions, { actions: "write", contents: "write", metadata: "read" });
  assert.equal(manifest.redirect_url, "http://127.0.0.1:53681/github/callback");
  assert.throws(() => validateGitHubCredentials({ appId: "invalid", privateKey: "private" }), /numeric/);
  assert.throws(() => validateGitHubCredentials({ appId: "123", privateKey: "private" }), /valid GitHub App PEM/);
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  assert.equal(validateGitHubCredentials({ appId: 123, installationId: 456, privateKey }).appId, "123");
});

test("CLI credential commands contain identifiers only and reject unknown flags", () => {
  const commands = credentialCommands("GOOGLE_REFRESH_TOKEN");
  assert.deepEqual(commands.github, ["secret", "set", "GOOGLE_REFRESH_TOKEN", "--repo", "aleatur/aleaturweb"]);
  assert.ok(commands.vercel.includes("--sensitive"));
  assert.ok(!commands.vercel.includes("--value"));
  assert.ok(!commands.vercel.includes("--token"));
  assert.ok(credentialCommands("ADMIN_ORIGIN").vercel.includes("--no-sensitive"));
  assert.throws(() => credentialCommands("INVALID;VALUE"));
  assert.deepEqual(parseFlags(["--apply", "--file", "C:/private/client.json"], { "--apply": "boolean", "--file": "value" }), { "--apply": true, "--file": "C:/private/client.json" });
  assert.throws(() => parseFlags(["--file", "--apply"], { "--apply": "boolean", "--file": "value" }), /Provide a value/);
  assert.throws(() => parseFlags(["--apply", "--apply"], { "--apply": "boolean" }), /repeated/);
});

test("a new workstation requires explicit provider replacement when credentials already exist", () => {
  const remote = { vercelNames: new Set(["GOOGLE_CLIENT_ID"]), githubNames: new Set(["ALEATUR_GITHUB_APP_PRIVATE_KEY"]) };
  assert.throws(() => ensureProviderOverwrite({}, remote, "google", false), /rotate-google/);
  assert.throws(() => ensureProviderOverwrite({}, remote, "github", false), /rotate-github/);
  assert.throws(() => ensureProviderOverwrite({ google: { clientId: "locally-authorized-only" } }, remote, "google", false), /rotate-google/);
  assert.doesNotThrow(() => ensureProviderOverwrite({ google: { clientId: "saved", installationAuthorized: true } }, remote, "google", false));
  assert.doesNotThrow(() => ensureProviderOverwrite({}, remote, "github", true));
});

test("the administration domain migration retains the existing encrypted provider state", () => {
  const state = { schema: 1, target: { ...target, origin: "https://aleatur.vercel.app" }, google: { refreshToken: "stored-value" }, pendingManifest: { port: 65417, state: "pending-state" } };
  const migrated = normalizeCheckpoint(state);
  assert.equal(migrated.target.origin, "https://admin.aleaturperfumes.com.ar");
  assert.equal(migrated.google, state.google);
  assert.equal(migrated.pendingManifest, state.pendingManifest);
  assert.deepEqual(normalizeCheckpoint(migrated), migrated);
  for (const changed of [{ repository: "other/repository" }, { scope: "other" }, { origin: "https://unrelated.example" }]) {
    assert.throws(() => normalizeCheckpoint({ ...state, target: { ...state.target, ...changed } }), /target differs/);
  }
});

test("Vercel setup accepts the exact callback or a verified project callback for the admin domain", () => {
  const callback = "https://admin.aleaturperfumes.com.ar/api/admin/callback";
  const project = "aleatur-project";
  assert.equal(callbackConfigured({ redirectUris: [callback] }, project), true);
  const app = { projectRedirectUris: [{ projectId: project, path: "/api/admin/callback" }] };
  const domain = { name: "admin.aleaturperfumes.com.ar", verified: true };
  assert.equal(callbackConfigured(app, project, domain), true);
  assert.equal(callbackConfigured(app, project, { ...domain, verified: false }), false);
  assert.equal(callbackConfigured(app, "other-project", domain), false);
  assert.equal(callbackConfigured(app, project, { ...domain, name: "www.aleaturperfumes.com.ar" }), false);
  assert.equal(callbackConfigured({ projectRedirectUris: [{ projectId: project, path: "/other/callback" }] }, project, domain), false);
});
