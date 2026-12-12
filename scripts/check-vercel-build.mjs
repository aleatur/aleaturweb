import { execFileSync } from "node:child_process";
import { validationEnvironment } from "./lib/validation-environment.mjs";

// Git pushes can reach Vercel before CI finishes. Check the built storefront
// and the panel contracts with local fixtures and no production credentials.
execFileSync(process.execPath, [
  "--test", "tests/admin-*.test.mjs", "tests/catalog-query.test.mjs",
  "tests/product-pages.test.mjs", "tests/sites-worker.test.mjs", "tests/whatsapp-measurement.test.mjs",
], { stdio: "inherit", env: validationEnvironment() });
