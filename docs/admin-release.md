# Admin publication worker

The Admin publishes a frozen, private release through `.github/workflows/admin-publish.yml`. The dispatch input contains one UUID. The runner retrieves the approved payload from the authenticated Admin job endpoint. Draft values and photo originals stay outside workflow inputs, workflow artifacts and the public repository.

## Required access

Install the Aleatur GitHub App on `aleatur/aleaturweb` with repository Contents and Actions write permissions and Metadata read permission. The server uses its installation ID to request a repository-limited token for dispatch. The workflow checks out `main` with its read-only workflow token, installs locked dependencies, and then creates a short-lived installation token for the publication push. This allows GitHub checks and the Vercel Git integration to run for the resulting commit.

Configure these values as server secrets on Vercel.

| Name | Value |
| --- | --- |
| `ALEATUR_GITHUB_APP_ID` | Numeric GitHub App ID |
| `ALEATUR_GITHUB_INSTALLATION_ID` | Numeric installation ID for Aleatur |
| `ALEATUR_GITHUB_APP_PRIVATE_KEY` | PEM key belonging to the App |
| `ALEATUR_JOB_SECRET` | Random callback secret with at least 32 characters |
| `ADMIN_ORIGIN` | `https://admin.aleaturperfumes.com.ar`, hosting `/api/admin` |

Configure GitHub repository Actions secrets `ALEATUR_GITHUB_APP_ID`, `ALEATUR_GITHUB_APP_PRIVATE_KEY`, `ALEATUR_JOB_SECRET`, `ADMIN_ORIGIN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REFRESH_TOKEN`. Use the Google connection described in [Google setup](admin-google.md). The reviewed workflow must already exist on `main` before the first dispatch.

The workflow explicitly sets `PUBLIC_ORIGIN=https://www.aleaturperfumes.com.ar`. The worker uses `ADMIN_ORIGIN` only for private job requests and verifies public pages, the release marker and product images on `PUBLIC_ORIGIN`. It rejects the same origin for both roles.

## Publication sequence

1. Retrieve the frozen payload through `GET /api/admin?action=job&id=<UUID>` using the callback bearer secret.
2. Check current `main`, the release base revision and whether this UUID already produced a commit. Concurrent content changes require a new review. An unrelated code-only update can be retained.
3. Download only the selected Drive originals and verify their stable file IDs, product identities, approved source hashes, pixel counts, formats and framing. A source changed after review requires another approval. Encode all selected photos before replacing the requested generated files.
4. Apply explicit product changes and the approved home configuration. A previous Sheets discrepancy continues until a publication explicitly reconciles it.
5. Check that `main` has not moved, then validate the catalog and image inventories, administration, deployment packaging, public metadata and Sites build. The validation subprocesses receive a minimal environment and use local fixtures. A normal publication checksums and decodes only the approved photo IDs. An empty photo selection checks inventory without decoding derivatives. Restores and the regular CI workflow still scan all image bytes.
6. Compare the previous checkout's release marker and both snapshot hashes against the live marker, home page and catalog. Stop before any Sheets write if the check fails. Recheck `main`, then apply field-level master changes with conflict checks.
7. Commit only the generated catalog, home, image manifests, approved derived assets and release marker. Check `main` again before syncing the master and immediately before pushing through the installation token. The push remains a normal fast-forward. If the branch advances, review the retained draft and start from the current revision; never force a push. The history distinguishes a moved branch, a rejected repository rule and an unconfirmed send without exposing command output.
8. Wait for the production marker, verify both HTML revisions and check affected routes in groups of four. Visibility changes also check that the canonical AVIF and WebP respond as expected, including 404 for hidden products. Compare each retained variant of a selected photo against its SHA-256. A published product with a gallery keeps its canonical pair and gallery sizes. A published product without a gallery also keeps its square responsive variants. Archive accepted pending Drive originals after verification and report archive errors separately.

The source `public/admin-release.json` is the panel receipt. Each build derives `dist/client/admin-release.json` and the HTML metadata from the actual catalog and home files, normalizing CRLF to LF. The UUID survives only when both hashes match the receipt. A direct snapshot change produces `id: null` until the next panel publication. No operator or draft data is written to this file.

The signed-in panel reads the private history while a release is running and reloads the master after it stops. Once synchronization starts, a failure keeps the draft protected until recovery. A reported commit also protects the draft if the first deployment callback was interrupted. Workflow concurrency is an additional guard for `main`.

## Image provenance

New canonical and gallery output records contain their actual `encoder` object. This per-product value takes precedence over the inherited manifest-level encoder for those records. The historical records retain their original codecs and bytes. The processing recipes remain the checked-in canonical and gallery recipes. A runner can therefore encode an approved replacement with its locked Sharp version without claiming the original historical encoder produced it.

The Vercel package omits unpublished product assets. In a saved draft, the authenticated preview uses a pending Drive photo first. For a product returning to the storefront with its existing photo, the server selects a reviewed WebP from the source inventory and reads that file from GitHub at the deployed commit. The response is private and uncached. If that request fails, the preview shows a message. Original and derivative files remain in the repository, so omission from a deployment does not make them confidential.

The gallery crop uses reviewed, oriented source pixels. Native transparency requires useful alpha from the source. A photographic presentation retains its complete background. Canonical fallback and social images retain the complete original product with the white-canvas recipe. Automatic background reconstruction is unavailable. Originals remain in Drive, where file IDs remain stable after renaming or archiving. The manifest retains the previous source hash and background treatment. Previous full manifest versions remain in Git history.

## Retry and restore

A commit contains `Aleatur-Release` followed by the publication UUID. A retry can verify the original commit after a later code change if it is still an ancestor of `main` and the release files, product images and masks are identical. It never repeats the Git push or Sheets write when the commit is found. Before a commit exists, the Google adapter accepts a replay when live values already equal the approved result.

While waiting for the marker, the worker can stop early on an explicit Vercel failure for that commit in [GitHub commit statuses](https://docs.github.com/en/rest/commits/statuses#get-the-combined-status-for-a-specific-reference). An unavailable status endpoint leaves storefront verification in charge. After a failed deployment, resolve the cause and redeploy the expected content in Vercel before choosing **Reintentar verificación**. The panel does not initiate a Vercel redeploy.

Restore uses the previous release's before and after revisions. Only generated paths are eligible. Every target must still match the publication being reversed before restoration begins. Files that were introduced by that publication are removed, previous variants and masks are recovered, and the result goes through the same validation and deployment sequence. The server supplies inverse master changes and checks that the selected publication is eligible for restoration.

If the worker is interrupted before its usual callback, the final workflow step reports the interruption. The server must preserve an existing detailed failure and an already complete publication when a duplicate callback arrives.

## Local verification

Run `npm run test:admin` and `npm run test:deployment`. The fixtures cover source identity, atomic batch preparation, native alpha, derivative validation, release recovery, revision checks, deployment filtering, GitHub App authentication and dispatch input restrictions. These tests use disposable directories and mocked GitHub requests.

Production activation requires a real authorized Admin login, a private Google connection, a configured callback secret and a repository installation that can push. Verify one approved publication from the panel, its Vercel deployment and its production photos before handing over access.

### Tandas de visibilidad

El panel congela en cada trabajo hasta 100 IDs con la versión del borrador y las visibilidades observadas. El proceso verifica Sheets y solo escribe `PUBLICAR` en la pestaña correspondiente del maestro. La tanda mantiene las fotos y la configuración de portada. Al confirmar el despliegue se quitan del borrador solo los cambios de visibilidad aplicados. Los cambios en otros campos de esas fichas se conservan y se actualiza su base de visibilidad. Los reintentos conservan el ID del trabajo y reconocen las celdas ya aplicadas.
