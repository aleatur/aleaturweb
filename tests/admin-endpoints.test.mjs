import { createServer } from "node:http";
import test from "node:test";
import assert from "node:assert/strict";
import admin from "../api/admin.js";

test("administration HTTP routes protect private data and never cache a session", async () => {
  const server = createServer(admin);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port + "/api/admin";
  try {
    const session = await fetch(base + "?action=session");
    assert.deepEqual(await session.json(), { user: null, csrf: null });
    assert.match(session.headers.get("cache-control"), /no-store/);
    for (const action of ["bootstrap", "photos", "access", "history", "editorial-preview"]) {
      assert.equal((await fetch(base + "?action=" + action)).status, 401);
    }
    for (const action of ["draft", "publish-visibility", "publish-editorial"]) {
      assert.equal((await fetch(base + "?action=" + action, { method: "POST" })).status, 401);
    }
    assert.equal((await fetch(base + "?action=job")).status, 403);
    process.env.VERCEL_ENV = "preview";
    assert.equal((await fetch(base + "?action=login")).status, 403);
  } finally {
    delete process.env.VERCEL_ENV;
    await new Promise((resolve) => server.close(resolve));
  }
});
