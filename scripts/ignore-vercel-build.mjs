import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const revisionPattern = /^[a-f0-9]{40}$/i;
const irrelevantPaths = [
  /^(?:AGENTS|CONTRIBUTING|README|design-qa)\.md$/,
  /^docs\/(?!images\/).+\.md$/,
  /^tests\/(?:[^/]+\/)*[^/]+\.test\.mjs$/,
  /^\.github\/workflows\/[^/]+\.ya?ml$/,
];

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 10000,
    maxBuffer: 4 * 1024 * 1024,
  });
}

export function evaluateVercelBuild({ environment = process.env, cwd = process.cwd() } = {}) {
  const build = (reason) => ({ ignore: false, reason });
  const previous = environment.VERCEL_GIT_PREVIOUS_SHA;
  const current = environment.VERCEL_GIT_COMMIT_SHA;
  if (environment.VERCEL !== "1" || !environment.VERCEL_GIT_PROVIDER) {
    return build("Missing Vercel Git context.");
  }
  if (environment.VERCEL_FORCE_NO_BUILD_CACHE === "1") return build("A fresh build was requested.");
  if (!revisionPattern.test(previous || "") || !revisionPattern.test(current || "")) {
    return build("Missing deployment revisions.");
  }
  if (previous.toLowerCase() === current.toLowerCase()) return build("Rebuilding the same commit.");

  try {
    if (git(["rev-parse", "--verify", "HEAD"], cwd).trim().toLowerCase() !== current.toLowerCase()) {
      return build("The checkout does not match the deployment commit.");
    }
    if (git(["cat-file", "-t", previous], cwd).trim() !== "commit") return build("The previous revision is not a commit.");
    git(["merge-base", "--is-ancestor", previous, current], cwd);
    // Compare with the last successful deployment, including every commit in a push.
    // Disabling rename detection keeps a moved runtime file visible at its old path.
    const output = git(["diff", "--name-only", "--no-renames", "-z", previous, current, "--"], cwd);
    const files = output.split("\0").filter(Boolean);
    if (!files.length) return build("No changed files could establish a safe skip.");
    if (!files.every((file) => irrelevantPaths.some((pattern) => pattern.test(file)))) {
      return build("Deployment inputs changed.");
    }
    return { ignore: true, reason: "Only documentation, tests or GitHub workflows changed." };
  } catch {
    return build("Git history could not establish a safe skip.");
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = evaluateVercelBuild();
  console.log(`${result.ignore ? "Skipping" : "Building"} Vercel deployment. ${result.reason}`);
  // Vercel continues on exit 1 and skips on exit 0.
  process.exitCode = result.ignore ? 0 : 1;
}
