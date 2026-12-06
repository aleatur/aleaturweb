# Admin production credential setup

These operator helpers connect the Google account that manages Aleatur's catalog and a GitHub App that publishes approved changes. The existing Vercel sign-in setup is documented separately. Run the helpers on the Windows workstation under the account that will maintain the connection.

The destination is explicit in the helper code:

- Vercel scope and project are both `aleatur`.
- GitHub repository is `aleatur/aleaturweb`.
- Admin production origin is `https://admin.aleaturperfumes.com.ar`.
- Public deployment verification uses `https://www.aleaturperfumes.com.ar`.

Credential values travel to the CLIs through standard input. The scripts display names and status only. Keep client JSON and PEM files in a private local directory outside the repository. Do not paste them, refresh tokens or job credentials into a chat, issue or command argument.

## Owner actions and prerequisites

The perfumery owner must authorize the Vercel account, Google consent and GitHub App creation or installation. These approvals cannot be supplied by a source-code change.

1. Install Node.js 22, Volta, Vercel CLI and GitHub CLI on the workstation.
2. Run `vercel login` with the perfumery's account. Confirm that the account can inspect the `aleatur` project under scope `aleatur`.
3. Run `gh auth login` with an account allowed to configure Actions secrets for `aleatur/aleaturweb`. Code write access alone may not allow secret administration.
4. Confirm that the Admin API and `admin-publish.yml` workflow have been deployed before trying the first publication. The new environment values require a Vercel deployment to become active.

The helpers check the selected Vercel project and GitHub repository before `--apply`. They store production credentials only. Preview deployments use isolated Google resources and the preview settings described in [Google setup](admin-google.md).

## Administration domain migration

Attach `admin.aleaturperfumes.com.ar` to the existing Aleatur Vercel project and verify its DNS and TLS. Register the exact callback `https://admin.aleaturperfumes.com.ar/api/admin/callback` in the existing Aleatur Admin identity App. An existing project callback for the same project and path is also accepted while the new domain is verified in that project. New identity Apps register only the exact callback.

Run the preflight, then apply the targeted origin update:

```powershell
node scripts/admin-setup-vercel.mjs --migrate-origin
node scripts/admin-setup-vercel.mjs --apply --migrate-origin
```

The migration validates the perfumery's Vercel account, project, GitHub repository and callback before writing `ADMIN_ORIGIN` to Vercel Production and the Actions repository secret. It retains the provider credentials and shared job secret. The existing Windows checkpoint with the former `https://aleatur.vercel.app` origin is accepted only for the same Aleatur scope, project and repository, and is saved with the new target. Its pending GitHub manifest handshake is retained.

Redeploy the approved `main` revision so that the new production environment becomes active. Test the login callback, session, catalog and photos on the administration domain. The cookie is host-bound, so the operator signs in again on the new domain. Verify private routes and the API are unavailable on the storefront host. Remove superseded OAuth callback entries after the new login has been verified.

## Google consent

Use a Google Cloud project controlled by Aleatur. Enable the Google Drive API and Google Sheets API. Configure the OAuth consent application, then create an OAuth client of type **Desktop app** and download its client JSON. Desktop authorization supports a temporary loopback callback on Windows and avoids maintaining a public setup endpoint.

The owner must complete the Google publishing or verification requirements that apply to the consent application and its scopes. An External consent application left in Testing can issue refresh tokens that expire after seven days for these scopes. Verify the consent application's production state before accepting the connection as permanent.

From the repository root, run this command using the downloaded file's actual absolute path:

```powershell
node scripts/admin-connect-google.mjs --credentials-file 'C:/Users/OWNER/Downloads/aleatur-oauth-client.json' --apply
```

The helper opens a local page. Continue to Google and choose the perfumery account that can edit the master and both photo folders. Grant the displayed Drive and Sheets permissions. The helper exchanges the authorization code with PKCE, verifies refresh-token renewal and checks the exact spreadsheet and folder IDs before installing the connection.

Add `--account-email <perfumery-email>` to require that exact Google account. The helper confirms and displays the authorized email after verification, saves it in the encrypted checkpoint, and checks it again during retries.

For an existing OAuth Web client, add this exact callback to the client's authorized redirect URIs, download the updated JSON, and run:

```powershell
node scripts/admin-connect-google.mjs --credentials-file 'C:/Users/OWNER/Downloads/aleatur-web-client.json' --redirect-uri 'http://127.0.0.1:53682/oauth2/callback' --apply
```

Use `--no-open` when opening the printed local URL manually. The helper listens only on the loopback interface and expires the authorization attempt after ten minutes. The JSON must contain the Web callback exactly. The Desktop flow chooses a free local port automatically.

The following values are configured in both Vercel production and GitHub Actions:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REFRESH_TOKEN`
- `ALEATUR_JOB_SECRET`
- `ADMIN_ORIGIN`

The master spreadsheet and folder IDs retain their existing defaults. See [Google setup](admin-google.md) for resource IDs and field-level permissions.

## GitHub App creation with the manifest helper

The GitHub App should belong to the `aleatur` account. It needs Contents write, Actions write and the implicit Metadata read permission. Install it with **Only select repositories** and choose **aleaturweb**.

Run:

```powershell
node scripts/admin-connect-github.mjs --manifest --apply
```

The helper opens a local page containing the GitHub registration form. Continue with the account that can create the App under Aleatur and confirm its creation. GitHub returns a one-time code to the local callback. The helper exchanges it directly, stores the returned private key encrypted and opens the App installation page.

Select the Aleatur account and only `aleaturweb`. The helper waits for that installation, checks its owner and permissions and verifies that its accessible repository list contains only `aleatur/aleaturweb`. An installation covering all repositories is rejected. No private key needs to be copied from a browser.

The local manifest handshake is encrypted in the checkpoint before the registration page opens. Its listener remains active for thirty minutes. If it pauses, run the same manifest command again to resume the same port and state. Keep the existing browser tab, or refresh its callback after resuming, so that an already created App can finish without creating another one. Use `--port 65417` for an explicit local port on the first run. After the private key has been received, retries use `--apply` without `--manifest` and reuse the App.

For a private App, the GitHub user or organization that owns it must be the repository owner. If the current account cannot create the App there, the owner must complete this registration. Do not create a replacement App under an unrelated personal account.

## Existing GitHub App

If Aleatur already owns an appropriate App, generate or download its PEM private key through the App settings and keep it outside the repository. The App ID and installation ID are identifiers, so they can be supplied as arguments:

```powershell
node scripts/admin-connect-github.mjs --app-id 123456 --installation-id 12345678 --private-key-file 'C:/Users/OWNER/Downloads/aleatur-admin.pem' --apply
```

Omit `--installation-id` to discover the App installation for `aleatur/aleaturweb`. This mode verifies an existing installation immediately. Complete its installation in GitHub first.

The helper configures these values in Vercel production and Actions:

- `ALEATUR_GITHUB_APP_ID`
- `ALEATUR_GITHUB_APP_PRIVATE_KEY`
- `ALEATUR_JOB_SECRET`
- `ADMIN_ORIGIN`

`ALEATUR_GITHUB_INSTALLATION_ID` is configured in Vercel production only. The release workflow uses the App ID and PEM to obtain a short-lived repository installation token. The server additionally uses the installation ID. Existing `ADMIN_ORIGIN` entries are preserved. [Release permissions and behavior](admin-release.md)

## Retry and local checkpoint

The helpers share `%LOCALAPPDATA%/Aleatur/AdminCredentials/production.dpapi`. Windows CurrentUser DPAPI encrypts the full checkpoint. It contains the reusable Google connection, the GitHub App key and the single shared job credential. The file is outside the repository and can be decrypted only in the Windows user's security context. Preserve it using the workstation's private backup process.

Run setup commands sequentially. A local process lock prevents two helpers from generating different job credentials or overwriting the checkpoint concurrently. An interrupted process releases its Windows resources, and the next run can remove a lock whose process no longer exists.

After a successful local authorization, retry platform configuration without supplying client or key files again:

```powershell
node scripts/admin-connect-google.mjs --apply
node scripts/admin-connect-github.mjs --apply
```

The same stored values are written again to their destinations. Existing `ADMIN_ORIGIN` entries are preserved. A failure after one platform succeeds is recoverable by rerunning the same command. CLI errors print a generic message and exit status so that their diagnostics cannot echo a submitted secret. Check account access and the platform status, then retry.

To authorize and verify locally without installing values on either platform, omit `--apply`. That mode still performs the selected Google consent or GitHub App creation and saves its encrypted checkpoint. A manifest creates an actual GitHub App even without `--apply`.

If a remote `ALEATUR_JOB_SECRET` already exists while the local checkpoint is missing, the helper stops before replacing it. Restore the checkpoint. Alternatively, import the existing job credential from a private local file with `--import-job-secret-file <absolute-path>`. The file must contain a base64url value of at least 32 bytes. The helper never reads a secret value back from a hosting provider.

Existing Google or GitHub credentials also require the matching local checkpoint. On a new workstation, restore it first. Replacing the existing provider connection requires `--rotate-google` or `--rotate-github` with the new credential source. The helper checks this before beginning an authorization or manifest creation when `--apply` is selected.

## Explicit rotation

Use `--rotate-google` with a new client JSON to replace the saved Google authorization. Reauthorization can also use the same client JSON. Verify the new deployment and a successful refresh before revoking the former connection in Google.

Use `--rotate-github` with the new App identifiers and PEM, or with `--manifest`, to replace the GitHub connection. Verify the deployed server and a publication before removing an old installation or key through GitHub. The helper retains the original Apps and keys on GitHub until their owner retires them.

`--rotate-job-secret` deliberately generates a fresh shared job credential and installs that same value in Vercel and Actions. Perform this rotation with no publication running. Apply the updated Vercel environment in a deployment before admitting another job. An environment update and an Actions secret update are separate platform operations, so the helper's rerun mechanism repairs a partial installation.

Never add a rotation flag during an ordinary retry. `--import-job-secret-file` requires `--rotate-job-secret` if it would replace a different value already stored locally.

## Final acceptance

After both connections are installed, deploy the configured Admin and sign in with the perfumery's allowed Vercel account. Verify the master list, Drive library, a draft save, a preview, an agreed publication, its matching deployment, and the final photo archive. An incorrect or expired Google authorization and an inaccessible GitHub installation must produce a recoverable error in the panel.

The helpers do not provision the database or the Vercel identity App. Configure those through the authentication setup and the Admin deployment instructions before the final acceptance.

## Provider references

- [Google Desktop OAuth and loopback authorization](https://developers.google.com/identity/protocols/oauth2/native-app)
- [Google OAuth production readiness](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance)
- [Register a GitHub App from a manifest](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest)
- [Manage GitHub App private keys](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps)
- [Vercel CLI environment variables](https://vercel.com/docs/cli/env)
