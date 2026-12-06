import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import test from "node:test";
import { bindOwnerSubject, consumeOAuth, ensureAuthSchema, findSession, getRole, getSql, listAccess, saveOAuth, saveSession, setAccess } from "../server/admin/store.mjs";
import { handleAuth, requireActor } from "../server/admin/auth.mjs";

test("private Postgres auth state expires, consumes OAuth once and revokes changed access", { skip: !process.env.ADMIN_TEST_DATABASE_URL }, async () => {
  const databaseUrl = new URL(process.env.ADMIN_TEST_DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(databaseUrl.hostname), "Auth integration tests require a local test database");
  const names = ["DATABASE_URL", "ALEATUR_ADMIN_OWNER_SUB", "ALEATUR_ADMIN_OWNER_ACCOUNT_ID", "ADMIN_ORIGIN", "VERCEL_APP_CLIENT_ID", "VERCEL_APP_CLIENT_SECRET"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  process.env.DATABASE_URL = process.env.ADMIN_TEST_DATABASE_URL;
  process.env.ALEATUR_ADMIN_OWNER_SUB = "test-owner";
  process.env.ADMIN_ORIGIN = "http://localhost:5173";
  const subject = `test-user-${randomBytes(8).toString("hex")}`;
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const oauthHash = randomBytes(32).toString("hex");
  let sql;
  try {
    await Promise.all([ensureAuthSchema(), ensureAuthSchema()]);
    sql = getSql();
    assert.equal(await getRole(subject), null);
    assert.equal(await getRole("test-owner"), "admin");
    await assert.rejects(setAccess("test-owner", null), { status: 400 });
    await setAccess(subject, "editor", "Perfumería");
    assert.equal(await getRole(subject), "editor");
    assert.ok((await listAccess()).some((entry) => entry.sub === subject && entry.name === "Perfumería"));
    await saveSession({ tokenHash, subject, name: "Aleatur", csrf: "per-session-csrf", expiresAt: new Date(Date.now() + 60_000) });
    const request = { headers: { cookie: `aleatur-admin=${token}` } };
    assert.deepEqual(await requireActor(request), { sub: subject, name: "Aleatur", csrf: "per-session-csrf", role: "editor" });
    await setAccess(subject, "admin", "Perfumería");
    assert.equal(await findSession(tokenHash), null);
    await assert.rejects(requireActor(request), { status: 401 });
    await saveSession({ tokenHash, subject, name: "Aleatur", csrf: "new-csrf", expiresAt: new Date(Date.now() - 60_000) });
    assert.equal(await findSession(tokenHash), null);
    await setAccess(subject, null);
    assert.equal(await getRole(subject), null);
    assert.equal(await findSession(tokenHash), null);
    await saveOAuth({ tokenHash: oauthHash, nonce: "nonce", verifier: "verifier", expiresAt: new Date(Date.now() + 60_000) });
    const attempts = await Promise.all([consumeOAuth(oauthHash), consumeOAuth(oauthHash)]);
    assert.deepEqual(attempts.filter(Boolean), [{ nonce: "nonce", verifier: "verifier" }]);
    await saveOAuth({ tokenHash: oauthHash, nonce: "expired", verifier: "expired", expiresAt: new Date(Date.now() - 60_000) });
    assert.equal(await consumeOAuth(oauthHash), null);
    delete process.env.ALEATUR_ADMIN_OWNER_SUB;
    process.env.ALEATUR_ADMIN_OWNER_ACCOUNT_ID = `${subject}-account`;
    process.env.VERCEL_APP_CLIENT_ID = "test-client";
    process.env.VERCEL_APP_CLIENT_SECRET = "test-secret";
    const headers = {};
    const response = { setHeader(name, value) { headers[name] = value; }, getHeader(name) { return headers[name]; }, end() {} };
    await handleAuth("login", { method: "GET", headers: {} }, response);
    assert.equal(response.statusCode, 303);
    const authorization = new URL(headers.Location);
    assert.equal(authorization.origin, "https://vercel.com");
    assert.equal(authorization.searchParams.get("redirect_uri"), "http://localhost:5173/api/admin/callback");
    assert.equal(authorization.searchParams.get("code_challenge_method"), "S256");
    const oauthStateHash = createHash("sha256").update(authorization.searchParams.get("state")).digest("hex");
    assert.ok(await consumeOAuth(oauthStateHash));
    await assert.rejects(bindOwnerSubject(subject, "different-account"), { status: 403 });
    await bindOwnerSubject(subject, `${subject}-account`);
    assert.equal(await getRole(subject), "admin");
    await assert.rejects(setAccess(subject, null), { status: 400 });
    assert.ok((await listAccess()).some((entry) => entry.sub === subject && entry.isOwner));
    await saveSession({ tokenHash, subject, name: "Owner", csrf: "owner-csrf", expiresAt: new Date(Date.now() + 60_000) });
    assert.equal((await findSession(tokenHash)).role, "admin");
    await bindOwnerSubject(`${subject}-new`, `${subject}-account`);
    assert.equal(await findSession(tokenHash), null);
  } finally {
    if (sql) {
      await sql`DELETE FROM aleatur_admin_sessions WHERE subject = ${subject}`;
      await sql`DELETE FROM aleatur_admin_access WHERE subject = ${subject}`;
      await sql`DELETE FROM aleatur_admin_oauth WHERE token_hash = ${oauthHash}`;
      await sql`DELETE FROM aleatur_admin_owner_binding WHERE account_id = ${`${subject}-account`}`;
      await sql.end();
    }
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});
