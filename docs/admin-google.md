# Google connection for Aleatur Admin

The runtime connects with the Google account that owns or can edit the Aleatur master and the two product photo folders. Configure the connection on the server and the release worker.

## Credentials

Create a Google Cloud project owned by Aleatur, enable the Google Drive API and Google Sheets API, and register an OAuth web application. Configure the exact authorization callback used during provisioning. Request offline access and consent so that Google issues a refresh token.

Configure these secrets through the hosting provider's environment-variable controls and GitHub Actions secrets. Keep the values out of Git and browser JavaScript.

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REFRESH_TOKEN`

The application needs `https://www.googleapis.com/auth/drive` and `https://www.googleapis.com/auth/spreadsheets` to read the existing library, create uploads, move completed originals, and update the existing master. The runtime also restricts every file operation to the configured photo folders. Use a Google account dedicated to the perfumery when possible.

Check the OAuth consent application's publishing state before launch. Google External applications left in Testing can issue refresh tokens with a seven-day lifetime for these scopes. Complete the Google requirements that apply to the account and consent application, then verify refresh-token renewal before declaring production ready.

## Production resources

The default IDs are the existing resources under `Mi unidad/Catálogo y web`.

| Resource | Drive ID |
| --- | --- |
| Master spreadsheet | `1BqvenwK6pcb6ya6ErmVGtsfZ34_VF9lNc36yblxHcgw` |
| Published originals | `1pF9FATKoNkFEkUJjxItyo9ZvFK6s5_Xt` |
| Pending photos | `1RWMMOsbjVNjuP5veZvMJa5drkXJtgDDH` |

The names and parent paths can change while the IDs remain stable. Configure explicit IDs to use another copy.

- `GOOGLE_SPREADSHEET_ID`
- `GOOGLE_PHOTOS_FOLDER_ID`
- `GOOGLE_PENDING_FOLDER_ID`

Every Vercel preview requires all three overrides and rejects each corresponding production ID. Provision a test spreadsheet and two separate test folders before enabling Google in a preview. Preview deployments must also have publishing disabled in the Admin API.

## Aleatur-owned photo copies

The published-originals folder remains the upload/archive target. The Admin selector preserves unrelated files from that folder and merges the verified copies in Aleatur's private Drive. The legacy photo IDs saved in drafts resolve server-side to exactly the verified copies. Never move the copies into the historical shared folder or broaden their visibility. The production Google OAuth account discovers the owner-only migration document and validates its reviewed checksum. Vercel previews do not access it; the production publication worker uses the same configuration.

Migrated source entries use `aleaturDriveSha256` or `cutoutAleaturDriveSha256` to find the private originals through Aleatur's migration registry. The source bytes, reviewed crops, masks, and generated assets are unchanged. Keep private Drive IDs out of public manifests.

## Homepage stock

Set `GOOGLE_MOVEMENTS_SPREADSHEET_ID` in Vercel Production to the Movimientos workbook ID. The existing Google connection needs read access to that workbook. The homepage reads `CÓDIGO` and `ESTADO` from columns B and I of the current Buenos Aires bimonthly tab, with headers on row 2. Carry rows that remain in `STOCK` into the next period's tab, for example `Ene-Feb 2027`. Test the homepage with fixture data locally. Vercel previews use editorial rotation without reading production Movimientos.

## Import and editing behavior

`readMaster()` uses the unified `Catálogo` tab, keyed by immutable product ID. `PRODUCTO` supplies the only editable name; `name` and the compatibility field `masterName` both reflect it. The old two-tab format is supported only as a fallback for unmigrated workbooks.

`writeMasterChanges()` accepts `{id, before, after}` entries. It reads live values, compares each edited field, and sends one atomic Sheets batch. Fields already equal to the proposed value make retries idempotent. A conflicting field returns HTTP 409. Writes preserve formulas, format and validation outside the edited cells. The caller must serialize panel writes with its database publication lock. Google Sheets has no conditional cell update, so the panel must reread conflicts before attempting a new publication.

New products append rows and inherit format and validation. Names beginning with `=` are written as literal strings. The Web brand lookup remains a formula pointing to the master. The image field accepts its own product ID or an empty value. The release pipeline validates the actual photo before a product becomes public.

## Photo upload and archival

`startUpload()` reserves a Drive file ID and creates an upload session inside the pending folder. The browser receives only the session URL and the file ID. Treat that URL as a temporary secret and avoid logging it. The browser sends the image to the Google resumable URL with a `PUT`. Subsequent chunks can use `Content-Range` in multiples of 256 KiB. Query an interrupted session with an empty `PUT` and `Content-Range: bytes */<total>` to find its accepted offset.

After upload, the API verifies that the file belongs to the configured folders and checks its size and MIME type. The release worker decodes the original and validates its source hash. The default maximum file size is 20 MiB. Accepted formats are JPEG, PNG, WebP and AVIF.

After the production release is verified, `archivePhoto()` moves the same Drive file ID to the published-originals folder. Existing originals are retained for recovery. A repeated archive operation is safe.

## References

- [Google OAuth scopes for Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
- [Resumable Drive uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads)
- [OAuth refresh-token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)
