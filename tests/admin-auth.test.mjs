import assert from "node:assert/strict";
import test from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { adminOrigin, assertMutation, bootstrapOwner, handleAuth, readCookie, requireActor, verifyIdentity } from "../server/admin/auth.mjs";
import { getSql, ownerSubject, validateAccess } from "../server/admin/store.mjs";

const { privateKey, publicKey } = await generateKeyPair("RS256");
const publicJwk = await exportJWK(publicKey);
const keys = createLocalJWKSet({ keys: [{ ...publicJwk, kid: "test", alg: "RS256" }] });
const nonce = "a-safe-unique-oauth-nonce";

function identityToken({ issuer = "https://vercel.com", audience = "aleatur-app", tokenNonce = nonce, expiration = "5m", issuedAt, notBefore = Math.floor(Date.now() / 1000) } = {}) {
  return new SignJWT({ nonce: tokenNonce, name: "Aleatur" })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject("vercel-user-123")
    .setIssuedAt(issuedAt)
    .setNotBefore(notBefore)
    .setExpirationTime(expiration)
    .sign(privateKey);
}

test("Vercel identity validates signature, audience, issuer, nonce and token lifetime", async () => {
  const options = { clientId: "aleatur-app", nonce, keys };
  assert.deepEqual(await verifyIdentity(await identityToken(), options), { sub: "vercel-user-123", name: "Aleatur" });
  assert.deepEqual(await verifyIdentity(await identityToken({ notBefore: Math.floor(Date.now() / 1000) + 2 }), options), { sub: "vercel-user-123", name: "Aleatur" });
  for (const changed of [
    { issuer: "https://example.com" },
    { audience: "another-app" },
    { tokenNonce: "another-browser" },
    { expiration: Math.floor(Date.now() / 1000) - 60 },
    { issuedAt: Math.floor(Date.now() / 1000) - 700 },
    { notBefore: Math.floor(Date.now() / 1000) + 30 },
  ]) {
    await assert.rejects(verifyIdentity(await identityToken(changed), options));
  }
  const attacker = await generateKeyPair("RS256");
  const forged = await new SignJWT({ nonce }).setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer("https://vercel.com").setAudience("aleatur-app").setSubject("vercel-user-123")
    .setIssuedAt().setExpirationTime("5m").sign(attacker.privateKey);
  await assert.rejects(verifyIdentity(forged, options));
});

test("opaque cookies reject duplicates and malformed values while supporting the HTTPS host prefix", () => {
  const previous = process.env.ADMIN_ORIGIN;
  process.env.ADMIN_ORIGIN = "https://aleatur.vercel.app";
  try {
    const token = "A".repeat(43);
    const cookie = `__Host-aleatur-admin=${token}`;
    assert.equal(readCookie({ headers: { cookie } }, "admin"), token);
    assert.equal(readCookie({ headers: { cookie: `${cookie}; ${cookie}` } }, "admin"), null);
    assert.equal(readCookie({ headers: { cookie: "__Host-aleatur-admin=short" } }, "admin"), null);
    assert.equal(readCookie({ headers: { cookie: `aleatur-admin=${token}` } }, "admin"), null);
    assert.equal(readCookie({ headers: { cookie: `__Host-aleatur-admin=${token}%00` } }, "admin"), null);
  } finally {
    if (previous === undefined) delete process.env.ADMIN_ORIGIN;
    else process.env.ADMIN_ORIGIN = previous;
  }
});

test("mutations require an authorized actor, matching origin and per-session CSRF token", () => {
  const previous = process.env.ADMIN_ORIGIN;
  process.env.ADMIN_ORIGIN = "https://aleatur.vercel.app";
  try {
    const actor = { role: "editor", csrf: "session-specific-csrf" };
    const headers = { origin: process.env.ADMIN_ORIGIN, "x-csrf-token": actor.csrf, "sec-fetch-site": "same-origin" };
    assert.doesNotThrow(() => assertMutation({ headers }, actor));
    for (const changed of [
      { origin: "https://example.com" },
      { origin: undefined },
      { "x-csrf-token": "incorrect" },
      { "x-csrf-token": undefined },
      { "sec-fetch-site": "cross-site" },
    ]) {
      assert.throws(() => assertMutation({ headers: { ...headers, ...changed } }, actor), { status: 403 });
    }
    assert.throws(() => assertMutation({ headers }, { ...actor, role: "viewer" }), { status: 403 });
  } finally {
    if (previous === undefined) delete process.env.ADMIN_ORIGIN;
    else process.env.ADMIN_ORIGIN = previous;
  }
});

test("anonymous session inspection works before provisioning and authentication fails closed", async () => {
  const names = ["ADMIN_ORIGIN", "DATABASE_URL", "ALEATUR_ADMIN_OWNER_SUB", "ALEATUR_ADMIN_OWNER_ACCOUNT_ID", "VERCEL_APP_CLIENT_ID", "VERCEL_APP_CLIENT_SECRET"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  for (const name of names) delete process.env[name];
  try {
    const headers = {}, response = { setHeader(key, value) { headers[key] = value; }, end(body) { this.body = body; } };
    assert.equal(await handleAuth("session", { method: "GET", headers: {} }, response), true);
    assert.deepEqual(JSON.parse(response.body), { user: null, csrf: null });
    await handleAuth("session", { method: "GET", headers: { cookie: "unrelated=existing-cookie" } }, response);
    assert.deepEqual(JSON.parse(response.body), { user: null, csrf: null });
    assert.equal(headers["Cache-Control"], "private, no-store");
    await assert.rejects(requireActor({ headers: {} }), { status: 401 });
    await assert.rejects(handleAuth("login", { method: "GET", headers: {} }, response), { status: 503 });
    await assert.rejects(handleAuth("session", { method: "POST", headers: {} }, response), { status: 405 });
    assert.throws(getSql, { status: 503 });
    assert.throws(ownerSubject, { status: 503 });
    assert.equal(await handleAuth("products", { method: "GET", headers: {} }, response), false);
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

test("admin origin only accepts an exact HTTPS origin or local development origin", () => {
  const previous = process.env.ADMIN_ORIGIN;
  try {
    for (const origin of ["https://aleatur.vercel.app", "http://localhost:5173"]) {
      process.env.ADMIN_ORIGIN = origin;
      assert.equal(adminOrigin(), origin);
    }
    for (const origin of ["http://aleatur.vercel.app", "https://user:secret@aleatur.vercel.app", "https://aleatur.vercel.app/admin", "https://aleatur.vercel.app?x=1", "invalid"]) {
      process.env.ADMIN_ORIGIN = origin;
      assert.throws(adminOrigin, { status: 503 });
    }
  } finally {
    if (previous === undefined) delete process.env.ADMIN_ORIGIN;
    else process.env.ADMIN_ORIGIN = previous;
  }
});

test("access changes validate stable Vercel identifiers and supported roles", () => {
  assert.doesNotThrow(() => validateAccess("vercel-user-123", "editor", "Aleatur"));
  assert.doesNotThrow(() => validateAccess("vercel-user-123", null));
  for (const args of [["", "editor"], ["email@example.com", "admin"], ["vercel-user", "owner"], ["vercel-user", "editor", "A".repeat(161)]]) {
    assert.throws(() => validateAccess(...args), { status: 400 });
  }
});

test("owner bootstrap only binds an immutable matching Vercel account and preserves explicit owner subjects", async () => {
  const owner = process.env.ALEATUR_ADMIN_OWNER_SUB, account = process.env.ALEATUR_ADMIN_OWNER_ACCOUNT_ID;
  delete process.env.ALEATUR_ADMIN_OWNER_SUB;
  process.env.ALEATUR_ADMIN_OWNER_ACCOUNT_ID = "immutable-owner";
  const bindings = [];
  const bind = async (...values) => bindings.push(values);
  try {
    assert.equal(await bootstrapOwner({ sub: "immutable-owner" }, null, { bind }), true);
    assert.deepEqual(bindings.pop(), ["immutable-owner", "immutable-owner"]);
    assert.equal(await bootstrapOwner({ sub: "pairwise-subject" }, "opaque-access", {
      bind,
      fetchUser: async (url, options) => {
        assert.equal(url, "https://api.vercel.com/v2/user");
        assert.equal(options.headers.Authorization, "Bearer opaque-access");
        return { ok: true, json: async () => ({ user: { id: "immutable-owner" } }) };
      },
    }), true);
    assert.deepEqual(bindings.pop(), ["pairwise-subject", "immutable-owner"]);
    assert.equal(await bootstrapOwner({ sub: "other-subject", name: "Perfumería" }, "other-token", {
      bind, fetchUser: async () => ({ ok: true, json: async () => ({ user: { id: "another-account", username: "perfumeriaaleatur-2897" } }) }),
    }), false);
    assert.equal(bindings.length, 0);
    process.env.ALEATUR_ADMIN_OWNER_SUB = "explicit-subject";
    assert.equal(await bootstrapOwner({ sub: "immutable-owner" }, null, { bind }), false);
    assert.equal(bindings.length, 0);
  } finally {
    if (owner === undefined) delete process.env.ALEATUR_ADMIN_OWNER_SUB; else process.env.ALEATUR_ADMIN_OWNER_SUB = owner;
    if (account === undefined) delete process.env.ALEATUR_ADMIN_OWNER_ACCOUNT_ID; else process.env.ALEATUR_ADMIN_OWNER_ACCOUNT_ID = account;
  }
});
