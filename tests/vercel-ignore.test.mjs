import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { evaluateVercelBuild } from "../scripts/ignore-vercel-build.mjs";

const script = fileURLToPath(new URL("../scripts/ignore-vercel-build.mjs", import.meta.url));

async function temporaryDirectory(t, prefix) {
  const parent = path.resolve(tmpdir());
  const root = await mkdtemp(path.join(parent, prefix));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), parent);
    assert.ok(path.basename(root).startsWith(prefix));
    await rm(root, { recursive: true, force: true });
  });
  return root;
}

async function fixture(t) {
  const root = await temporaryDirectory(t, "aleatur-vercel-ignore-test-");
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "--quiet");
  const commit = async (files) => {
    for (const [file, contents] of Object.entries(files)) {
      const target = path.join(root, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, contents);
    }
    git("add", "--all");
    git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "test fixture");
    return git("rev-parse", "HEAD");
  };
  const base = await commit({ "README.md": "initial documentation", "src/app.js": "initial application" });
  const environment = (current, previous = base) => ({
    VERCEL: "1", VERCEL_GIT_PROVIDER: "github", VERCEL_GIT_PREVIOUS_SHA: previous, VERCEL_GIT_COMMIT_SHA: current,
  });
  return { root, base, commit, environment, git };
}

test("skips only the explicitly allowed files across all commits since the last successful deployment", async (t) => {
  const { root, base, commit, environment } = await fixture(t);
  await commit({ "docs/admin.md": "updated documentation" });
  const current = await commit({ "tests/example.test.mjs": "test", ".github/workflows/ci.yml": "workflow" });
  assert.equal(evaluateVercelBuild({ cwd: root, environment: environment(current) }).ignore, true);
  const result = spawnSync(process.execPath, [script], { cwd: root, env: { ...process.env, ...environment(current) }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Skipping Vercel deployment/);
  assert.notEqual(base, current);
});

test("builds when a previous commit in the same push changed runtime code", async (t) => {
  const { root, commit, environment } = await fixture(t);
  await commit({ "src/app.js": "changed application" });
  const current = await commit({ "README.md": "documentation after code" });
  assert.equal(evaluateVercelBuild({ cwd: root, environment: environment(current) }).ignore, false);
});

test("builds for catalog, image manifests, assets, configuration and script changes", async (t) => {
  const { root, commit, environment } = await fixture(t);
  for (const file of [
    "src/data/catalog.generated.json", "src/data/home.generated.json", "docs/images/sources.json",
    "docs/images/outputs.json", "docs/images/gallery-masks/ALE-0001.png", "docs/images/README.md",
    "public/products/ALE-0001.webp", "vercel.json", "package-lock.json", "scripts/prepare-product-pages.mjs",
    "api/admin.js", "middleware.js", ".openai/hosting.json",
  ]) {
    const previous = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
    const current = await commit({ [file]: "changed input" });
    assert.equal(evaluateVercelBuild({ cwd: root, environment: environment(current, previous) }).ignore, false, file);
  }
});

test("builds for missing context, invalid revisions, first deployment, same commit and forced builds", async (t) => {
  const { root, base, commit, environment } = await fixture(t);
  const current = await commit({ "docs/admin.md": "documentation" });
  for (const overrides of [
    { VERCEL: undefined }, { VERCEL_GIT_PROVIDER: undefined }, { VERCEL_GIT_PREVIOUS_SHA: undefined },
    { VERCEL_GIT_COMMIT_SHA: undefined }, { VERCEL_GIT_PREVIOUS_SHA: "HEAD^" },
    { VERCEL_GIT_COMMIT_SHA: "HEAD" }, { VERCEL_GIT_PREVIOUS_SHA: current },
    { VERCEL_GIT_COMMIT_SHA: base }, { VERCEL_FORCE_NO_BUILD_CACHE: "1" },
  ]) {
    assert.equal(evaluateVercelBuild({ cwd: root, environment: { ...environment(current), ...overrides } }).ignore, false);
  }
});

test("builds without Git history or with an unavailable previous commit", async (t) => {
  const { root, commit, environment } = await fixture(t);
  const current = await commit({ "README.md": "documentation" });
  assert.equal(evaluateVercelBuild({ cwd: root, environment: environment(current, "0".repeat(40)) }).ignore, false);
  const outside = await temporaryDirectory(t, "aleatur-vercel-ignore-no-git-");
  assert.equal(evaluateVercelBuild({ cwd: outside, environment: environment(current) }).ignore, false);
  const result = spawnSync(process.execPath, [script], { cwd: outside, env: { ...process.env, ...environment(current) }, encoding: "utf8" });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /Building Vercel deployment/);
});

test("builds for a move from runtime code into an otherwise ignored path", async (t) => {
  const { root, commit, environment, git } = await fixture(t);
  await mkdir(path.join(root, "docs"));
  git("mv", "src/app.js", "docs/app.md");
  const current = await commit({ "docs/admin.md": "documentation" });
  assert.equal(evaluateVercelBuild({ cwd: root, environment: environment(current) }).ignore, false);
});

test("builds if distinct commits have identical trees or the previous revision is not an ancestor", async (t) => {
  const { root, base, commit, environment, git } = await fixture(t);
  await commit({ "README.md": "temporary change" });
  const current = await commit({ "README.md": "initial documentation" });
  assert.equal(evaluateVercelBuild({ cwd: root, environment: environment(current) }).ignore, false);
  assert.equal(evaluateVercelBuild({ cwd: root, environment: environment(base, current) }).ignore, false);
  assert.notEqual(base, current);
  git("checkout", "--quiet", base);
  const branchCommit = await commit({ "docs/admin.md": "another history" });
  assert.equal(evaluateVercelBuild({ cwd: root, environment: environment(branchCommit, current) }).ignore, false);
});

test("connects the command using Vercel's exit convention", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.equal(config.ignoreCommand, "node scripts/ignore-vercel-build.mjs");
});
