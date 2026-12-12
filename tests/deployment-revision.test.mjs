import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { deploymentMarker, snapshotRevision } from "../scripts/lib/deployment-revision.mjs";
import { validationEnvironment } from "../scripts/lib/validation-environment.mjs";
import { assertProductionBaseline, deploymentFailed, runRelease, verifyProduction } from "../scripts/admin-release.mjs";

const id = "80da461b-7e32-47d3-ac05-448c6e5b89db";
const origin = "https://storefront.example.invalid";

test("validation keeps process essentials without using the job's credentials, resources or control files", () => {
  const essentials = { Path: "node", HOME: "/tmp", TEMP: "/tmp", CI: "true" };
  assert.deepEqual(validationEnvironment({
    ...essentials, ALEATUR_PHOTO_LIBRARY_CUTOVER: "1", ADMIN_TEST_DATABASE_URL: "fixture",
    ALEATUR_JOB_SECRET: "fixture", GOOGLE_REFRESH_TOKEN: "fixture", GITHUB_ENV: "fixture", VERCEL_ENV: "production",
  }), essentials);
});

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "aleatur-revision-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const save = (file, text) => writeFile(path.join(root, file), text);
  await mkdir(path.join(root, "src/data"), { recursive: true });
  await mkdir(path.join(root, "public"));
  await save("src/data/catalog.generated.json", "[]\n");
  await save("src/data/home.generated.json", "{}\n");
  const marker = { id, ...await snapshotRevision(root) };
  await save("public/admin-release.json", JSON.stringify(marker));
  return { root, marker, save };
}

test("a build keeps the panel receipt only for matching content, independent of Git line endings", async (t) => {
  const { root, marker, save } = await fixture(t);
  await save("src/data/catalog.generated.json", "[]\r\n");
  assert.deepEqual(await deploymentMarker(root), marker);
  for (const [name, edit, original] of [["catalog", "[{}]", "[]"], ["home", '{"hero":{}}', "{}"]]) {
    const file = `src/data/${name}.generated.json`;
    await save(file, edit + "\n");
    const actual = await deploymentMarker(root);
    assert.equal(actual.id, null);
    assert.notEqual(actual[name + "Sha256"], marker[name + "Sha256"]);
    assert.deepEqual(actual, { id: null, ...await snapshotRevision(root) });
    await assert.rejects(verifyProduction({ root, origin, id }), /preparado/);
    await save(file, original + "\n");
  }
  assert.deepEqual(JSON.parse(await readFile(path.join(root, "public/admin-release.json"), "utf8")), marker);
});

test("both storefront pages and the deployed receipt must match main before synchronization", async (t) => {
  const { root, marker } = await fixture(t);
  let remote = marker;
  let stalePage;
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url.origin, origin);
    if (url.pathname === "/admin-release.json") return Response.json(remote);
    const name = url.pathname === "/" ? "home" : "catalog";
    const revision = url.pathname === stalePage ? "old" : marker[name + "Sha256"];
    return new Response(`<meta name="aleatur-${name}-revision" content="${revision}" />`);
  });
  await assertProductionBaseline(origin, id, marker);
  const verify = () => verifyProduction({ root, origin, id, timeoutMs: 75, intervalMs: 1 });
  assert.deepEqual(await verify(), { products: 0, photos: 0, verifiedFiles: 0 });
  for (const key of ["id", "homeSha256", "catalogSha256"]) {
    remote = { ...marker, [key]: "wrong" };
    await assert.rejects(assertProductionBaseline(origin, id, marker), /coincidan con main/);
    await assert.rejects(verify(), /todavía no sirve|otra revisión/);
  }
  remote = { ...marker, id: null };
  await assertProductionBaseline(origin, id, remote);
  remote = marker;
  for (stalePage of ["/", "/catalogo"]) {
    await assert.rejects(assertProductionBaseline(origin, id, marker), /coincidan con main/);
    await assert.rejects(verify(), /otra revisión/);
  }
});

test("only an explicit failed Vercel status on the right commit can cut verification short", async (t) => {
  const sha = "a".repeat(40);
  let reply;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, `https://api.github.com/repos/aleatur/aleaturweb/commits/${sha}/status`);
    assert.equal(options.headers.Authorization, undefined);
    return reply;
  });
  for (const [context, state, failed] of [["CI", "failure", false], ["Vercel", "pending", false], ["Vercel", "success", false], ["Vercel", "error", true], ["Vercel", "failure", true]]) {
    reply = Response.json({ sha, statuses: [{ context, state }] });
    assert.equal(await deploymentFailed(sha), failed);
  }
  reply = Response.json({ sha: "b".repeat(40), statuses: [{ context: "Vercel", state: "failure" }] });
  assert.equal(await deploymentFailed(sha), false);
  reply = new Response(null, { status: 403 });
  assert.equal(await deploymentFailed(sha), false);
});

test("a lost callback resumes on a later code commit without sending another release or writing to Google", async (t) => {
  const { root, marker, save } = await fixture(t);
  const git = (...args) => execFileSync("git", [
    "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", ...args,
  ], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "-q", "-b", "main");
  git("remote", "add", "origin", ".");
  git("add", ".");
  git("commit", "-qm", "fixture: publish", "-m", `Aleatur-Release: ${id}`);
  const publication = git("rev-parse", "HEAD");
  await save("app.js", "export const version = 2;\n");
  git("add", "app.js");
  git("commit", "-qm", "fixture: code update");
  const head = git("rev-parse", "HEAD");
  const adminOrigin = "https://admin.example.invalid";
  const callbacks = [];
  const unexpected = [];
  const job = { id, status: "queued", baseCommit: publication, products: [], photos: [] };
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    if (url.origin === adminOrigin && url.searchParams.get("action") === "job") {
      if (options.method === "POST") callbacks.push(JSON.parse(options.body));
      return Response.json(job);
    }
    if (url.origin === origin && options.method === "GET") {
      if (url.pathname === "/admin-release.json") return Response.json(marker);
      const name = url.pathname === "/" ? "home" : "catalog";
      return new Response(`<meta name="aleatur-${name}-revision" content="${marker[name + "Sha256"]}" />`);
    }
    unexpected.push(url.origin);
    throw new Error("Unexpected external request");
  });
  for (const previousCommit of [null, publication]) {
    job.previousCommit = previousCommit;
    callbacks.length = 0;
    await runRelease({ root, id, adminOrigin, publicOrigin: origin, secret: "x".repeat(32) });
    assert.deepEqual(callbacks.map((item) => item.status), ["deploying", "verifying", "complete"]);
    assert.ok(callbacks.every((item) => item.commit === publication));
    assert.equal(git("rev-parse", "HEAD"), head);
    assert.equal(git("status", "--short"), "");
    assert.deepEqual(unexpected, []);
  }
});
