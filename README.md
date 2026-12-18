# MailMark Studio

A Next.js application built with React and TypeScript: a Markdown workspace with CodeMirror editing, a live preview, short cloud links with optional editing, offline snapshots, a focused reader, Word/PDF downloads, and an HTML email composer.

## Workspace controls

The top bar keeps **Files**, **Share**, **Download**, and **Sign in** visible when editing. **My files**, also available in the sidebar, has **On this device** and **Google Drive** sections. Local Markdown/text imports create separate documents named after the source file and leave the current draft unchanged. Search and open them from **My files > On this device**; this panel and its selected section survive a reload. Google Drive shows uploaded and explicitly selected files with previews and sharing controls. After Google login, the account menu shows your verified name/email, account details, Drive files, and Sign out. **Tools** groups file import, Google Drive, version history, themes, action search, and a Quick guide. The sidebar explains each mode and includes document search; document menus remain visible. Editor layouts are labeled **Write**, **Side by side**, and **Preview**.

### Version history

Open **Tools > Version history** in the editor, or choose **Version history** from a document's sidebar menu. Previous content is captured before the first edit and then on edits at least a minute after the latest checkpoint; clearing, renaming, and switching drafts also preserve a checkpoint. **Save current version** creates an explicit checkpoint without duplicating identical consecutive versions. This is a bounded recovery history, not a backup of every keystroke.

Select a version to preview its source, **Open as new document** to keep both copies, or **Restore this version** and confirm. Restore preserves the current title and content in history before replacing them. History persists alongside each local draft, capped at 20 versions and 500,000 characters per document; older versions are discarded as those limits are reached. Copies start with their own history. Moving a document to Trash preserves its content, version history, ID and private sharing shortcut. Restore it from the sidebar’s Trash tab. Clearing browser data still removes the local workspace. Storage failures are shown explicitly; download important work for a durable backup. Existing drafts are migrated without losing their content, but edits made before this feature cannot be recovered.

No account is required for local editing. Sending through the site mailbox requires Google sign-in with an operator-authorized account. The Obsidian & Emerald dark theme is the default; the theme button switches to Warm Studio light mode.

- **Documents:** create and switch drafts in the sidebar. Document menus offer Rename, Move to folder, Favorites, Duplicate, Version history, and Move to Trash. Nested folders have their own menus for subfolders, rename, move and recoverable deletion. All, Starred, Recent and Trash views make documents easy to find. Search checks titles and content. Rename and move keep document IDs and links stable.
- **Editor:** choose Write, Side by side, or Preview. Use the formatting toolbar or command palette to insert Markdown, Mermaid diagrams, and KaTeX equations. Preview task checkboxes update the source. The chain button toggles proportional scroll synchronization; the preference survives reloads.
- **Outline:** H1-H3 headings use the same sanitized Markdown tree and heading IDs as the preview. Select a heading to scroll to it; the current section is highlighted.
- **Reader:** a reading progress bar, Sans/Serif fonts, adjustable text size, and Comfortable (68ch), Wide, or Full widths support focused reading. Use the print button to print or save as PDF. Editing a copy creates a separate library document.
- **Command palette:** press `Ctrl+K` (`Cmd+K` on macOS) to switch modes, documents, layouts, or themes; create a draft; insert blocks; or export. Press `Ctrl+\` (`Cmd+\` on macOS) to toggle Zen mode. Escape closes dialogs and restores focus.
- **Email studio:** compose HTML with a subject and preheader, inspect the inbox header, and switch between 600px desktop and 375px mobile previews. Copy Email-Ready HTML compiles CSS into inline styles locally, retaining responsive rules and Outlook conditional styles. An empty preheader is derived from the message body. Sending and test sending use the same compiled HTML.

The sidebar reports Saving, Saved on this device, or Save failed. Ctrl/Cmd+S retries saving and reports its actual result. Failed saves keep edits in memory, show Retry save and Backup workspace, and warn before closing. Drafts, reading preferences, the theme, and email composition are kept in this browser; clearing site data removes them. Download Markdown for a portable backup. Email delivery requires the optional server credentials and an authorized operator account below.

## Local workspace recovery and migration

Existing drafts load under the same md_studio_library key with their original IDs, Markdown, bounded history and sharing management keys. Folder, favorite, recent and Trash metadata are added in memory and stored as version 2 on the next save. No local drafts are uploaded automatically. Invalid, unreadable or unknown-version libraries are preserved and saving is blocked until the original storage is repaired/reloaded; use the workspace backup action to preserve recovery edits. A stale tab cannot overwrite a library changed by another tab: back up its pending edits, reload, then import the backup to recover separate copies.

**Tools > Backup local workspace** downloads documents, folders, Trash, history and private management keys as JSON. Keep the backup private. **Import workspace backup** adds recovered documents without replacing current work. ID conflicts receive new IDs and a recovered label; links within the imported backup are remapped together. Individual Markdown exports remain available. Backups contain private sharing keys, not Google sessions or attachments. Trash is retained until browser data is cleared; there is no automatic expiry or permanent-purge control in this change.

Use **Copy internal link** beside the document breadcrumb, then paste that Markdown into another local document. Backlinks list documents pointing to the current ID. Internal links require the destination to exist in that browser workspace; they do not share or sync a document with another person. The outline is a collapsible section below the library. On small screens, the editor offers Write or Preview without a narrow split pane.

## Run locally

Use Node.js 20.9 or later and npm. The App Router provides the React interface; the existing Express services run behind Next.js API routes.

```powershell
npm ci
npm run dev
```

Open `http://localhost:3000`. To use another port, run `npm run dev -- --port 3001`. Markdown editing, offline snapshots, and downloads do not require email credentials. Short links require the optional Neon setup below.

For production:

```powershell
npm run build
npm start
```

`npm start` serves the completed production build. During development, `npm run dev` updates the interface as files change.

For optional settings, copy [.env.example](.env.example) to `.env` only if `.env` does not already exist. For email sending, configure `MAIL_USER` and `MAIL_PASS` in the server environment (a Gmail app password). Enter the recipient in the email composer. Keep credentials out of source control. Sending requires the explicit Send email or Send test email action, a same-origin Google session, and a verified email matching MAIL_ALLOWED_SENDERS (comma-separated) or MAIL_USER when the allowlist is omitted. Google authentication must therefore also be configured for sending. Other accounts can compose and copy HTML. The legacy Express send endpoints cannot bypass this authorization. Recipient/header/content validation runs before transport creation; delivery errors do not expose provider details. The email preview is sandboxed; its dark simulation is an approximation of how an email client might display the message.

## Open as a VS Code project

Open [MailMark Studio.code-workspace](MailMark%20Studio.code-workspace). Use **Terminal > Run Task** for **Develop MailMark Studio**, **Build MailMark Studio**, **Typecheck MailMark Studio**, or **Test MailMark Studio**, or select **Debug MailMark Studio** and press F5. Stop an existing server before starting another on the same port.

The project consists of:

- [src/app/](src/app/): Next.js App Router pages and responsive light/dark styling.
- [src/components/](src/components/): React editor, Markdown renderer, reader, sharing dialog, and email composer.
- [src/store/use-studio-store.ts](src/store/use-studio-store.ts): persisted Zustand document library and preferences, with a hydration gate and save-failure reporting.
- [src/lib/markdown.ts](src/lib/markdown.ts): shared, memoized Markdown tree for sanitized rendering, task indexes, and the outline, including Mermaid and KaTeX support.
- [src/lib/email-compiler.ts](src/lib/email-compiler.ts): browser-local CSS inlining and escaped hidden preheaders for copied and sent email.
- [src/lib/](src/lib/): typed document loading, snapshot links, exports, and email templates.
- [src/pages/api/](src/pages/api/): Neon sharing API and the Next.js adapter for existing Express services.
- [db/shares.sql](db/shares.sql): idempotent Neon schema for shared documents and write limits.
- [server.js](server.js): legacy share storage, email sending, and export APIs.
- [docx-generator.js](docx-generator.js): native Word document generation.
- [public/](public/): shared export styles and the retained legacy interface/compatibility modules. The root workspace is the React application.
- [test/](test/): isolated regression tests.
- [next.config.ts](next.config.ts): server dependencies, export assets, and compatibility rewrites.
- [vercel.json](vercel.json): Next.js deployment configuration.

Vercel can detect this as a Next.js project. Set email environment variables in the deployment settings when sending is needed. Server PDF generation requires an installed browser; serverless environments may use the browser/print fallbacks described below. No deployment or real email delivery is performed by the test suite.

## Sharing

### Short cloud links

In the Markdown editor, choose **Share > Create short link**. This explicitly uploads a separate copy to Neon. The view link has the form `https://mailmark-studio.vercel.app/s/<random-id>`; it contains no document text. No Google login or Drive connection is required. The dialog shows a large QR code with a white quiet zone and offers a 1024px PNG download.

- **View-only link:** anyone holding it can read and export the latest saved document, without changing it.
- **Editable link:** enable **Allow edits** and select **Editable link** to copy its separate link or QR code. Recipients choose **Edit**, then **Save changes** (or Ctrl/Cmd+S). Reopening or choosing **Load latest** on the same link shows saved updates. This is explicit saving and reloading, not live simultaneous editing.
- **Owner access:** open **Owner controls and private management link**. Keep that link private and save it for recovery. It permits editing, changing access, replacing edit links, and deleting the shared document. The creating local draft remembers the management keys in this browser; **My files > On this device > Open shared document** opens the cloud copy. Clearing browser data or deleting the local draft loses that saved shortcut, so keep the private link separately. Google sign-in does not grant or recover ownership.
- Disabling edits blocks existing edit keys. Re-enabling allows the current edit key again; **Replace edit link** invalidates older edit keys. The view link continues to work. **Delete shared document** removes the live database record and revokes all its links; it does not erase local drafts, downloads, recipients' copies, or provider backups.
- Local changes do not automatically update the cloud copy. Open the shared document to edit it. Creating or editing a local copy never inherits shared ownership or overwrites collaborators.
- Concurrent saves use a database revision check. A stale save is rejected instead of overwriting newer work; pending edits stay in the editor. Download Markdown before reloading if you want to keep them. Leave/reload protection warns about unsaved changes. If a request times out, load the latest saved version before retrying; a timed-out creation can leave a cloud record whose keys were not received.
- Shares are unlisted links, not recipient-specific invitations or end-to-end encrypted documents. Anyone who obtains a view, edit, or owner link receives that link's access. Access keys stay in URL fragments and authorization headers; the database stores their SHA-256 hashes. Documents remain until the owner deletes them or the operator removes them. Lost owner keys cannot be recovered through Google sign-in.
- Documents support up to 100,000 characters and titles up to 200. Anonymous write limits are 20 creations and 120 saves/settings/deletions per client IP per hour. Only keyed hashes of client addresses are stored for limiting; expired entries are removed on the next sharing write. Hosting logs have separate retention. Monitor Neon storage/compute limits; the free plan has quotas and is not unlimited storage.

### Neon setup, step by step

1. Create a free account at [Neon](https://console.neon.tech/) and create a Postgres project named **mailmark-studio**. Choose the region closest to your Vercel Functions region (check Vercel project settings). No Neon Auth or Google integration is required.
2. In Neon, select **Connect**, then your production branch, database, and role. Keep **Connection pooling** enabled and copy the full Postgres connection string, including its TLS options. This is a password-bearing secret; do not paste it into chat or commit it.
3. In the project root, use the existing ignored `.env` file, or create `.env.local` if neither file exists. Add the pooled connection string as `DATABASE_URL="<your full Neon connection string>"` and the direct connection string (pooling disabled in Neon) as `DATABASE_URL_UNPOOLED="<your full direct Neon connection string>"`. Preserve existing settings. These variables are server-only, without `NEXT_PUBLIC_`. Next.js loads either file automatically; `.env.local` overrides `.env`, so avoid stale duplicate settings.

   Alternatively, the Neon CLI links the existing production project and pulls these variables without copying credentials manually:

   ```powershell
   npm i -g neon@latest
   neon init -y --org-id org-silent-poetry-44198027 --project-id lingering-river-56331026 --branch production --services postgres
   neon deploy
   ```

   Finish browser sign-in if prompted. The CLI uses `.env` when it already exists; otherwise it writes `.env.local`. The generated [neon.ts](neon.ts) declares the branch policy; Postgres is included on every branch. `neon deploy` applies that policy and pulls credentials; it does not deploy this Next.js application to Vercel or create its SQL tables. `.neon` is local project-link metadata and is ignored by Git.
4. In the project terminal, run:

   ```powershell
   npm run db:setup
   ```

   This creates the two tables and an expiry index from [db/shares.sql](db/shares.sql), checks table access, and preserves existing shared documents. Setup prefers the direct `DATABASE_URL_UNPOOLED` connection, falling back to `DATABASE_URL` for existing installations. Application queries continue using pooled `DATABASE_URL` through the existing Neon HTTP driver. Alternatively, run that SQL in Neon's SQL Editor on the same branch/database. Schema setup is an explicit release step; requests never create tables, and builds do not require database credentials.
5. In Vercel, open the linked **sifat-mail** project (the public domain is **mailmark-studio.vercel.app**), then **Settings > Environment Variables**. Add **DATABASE_URL** with the same pooled connection string for **Production** and mark it sensitive. Use a separate Neon branch/database for Preview or Development if you enable those environments; initialize its schema too. Keep existing Google/email variables. Save the variable, then deploy the updated application code. Changing an environment variable requires a new deployment; redeploying old code alone does not install this feature.
6. Verify with a small test document: create a view link; open it in another browser/private window; confirm there is no Save button. Enable edits and open the edit link there, save a change, and reload the owner/view link to confirm it appears. Try saving stale edits from another tab and confirm they are preserved with a conflict warning. Check the QR code, both themes, and Word/PDF exports. Finally disable edits and test the old edit link, then delete the test share and confirm all its links show an unavailable-document error.

Without `DATABASE_URL`, short links return an explicit unavailable message and the dialog offers offline snapshots. If the URL is configured but tables are missing, run setup against that database. Authentication/connection/service failures return a storage error without exposing credentials. Keep database credentials server-only and rotate them in Neon if exposed; changing the connection string also resets the hashed client-rate-limit identities.

Reference: [Neon connection instructions](https://neon.com/docs/connect/connect-from-any-app) and [Neon with Vercel](https://neon.com/docs/guides/vercel-overview).

### Offline snapshots and legacy links

- Choose **Use offline snapshot instead** to create a self-contained snapshot in the URL fragment. Recipients see that snapshot, regardless of their own saved draft or server restarts.
- Copy the entire link. The snapshot contains the document; anyone with the link can read it. Later edits require a new link.
- Password protection encrypts snapshots in the browser with AES-256-GCM and PBKDF2-SHA-256 (600,000 iterations, fresh salt and nonce). Use a unique passphrase of at least 12 characters and send it separately. The password is not stored or included in the URL. Recipients unlock in the Reader; local drafts remain untouched. Anyone who knows the password can decrypt or copy the content. Forgotten passwords cannot be recovered, and self-contained links cannot be revoked or reliably expired. This password feature applies to offline snapshots, not Neon links.
- Opening a snapshot leaves local drafts untouched. Reader exports and re-sharing use the displayed snapshot; Edit a copy adds a new local document without replacing the active draft.
- Snapshots support up to 100,000 characters. Large documents make long URLs that some messaging applications truncate. Download Markdown instead when needed. QR codes are offered only for short links.
- Legacy `/share/:id`, `/viewer/:id`, and `?id=...` links still work while their saved documents exist. Missing or invalid shares show an explicit error and never fall back to another draft.
- Legacy ID storage uses `data/shares.json`, or the directory set by `SHARES_DIR`. It is intended for a single persistent server process. Vercel cannot persist this file across invocations, so its legacy create endpoint returns 503; new snapshot links do not depend on it. Existing lost shares cannot be recovered from a link alone.

## Private vault

Open **Private vault** in the sidebar (`/vault`) and sign in with Google. This separate workspace supports folder paths, moving notes, folder rename/removal, Markdown editing and preview, `[[Note]]` and `[[Folder/Note|label]]` links through the Linked notes panel, backlinks, tags (including Bengali), full-content search, a clickable graph, daily notes, JSON backup/import, and Markdown import.

Drop multiple `.md`, `.markdown`, or `.txt` files into **Drop notes here**, or use its multi-file picker. Select notes individually or choose **Select visible** to move, format, or delete a batch. **Format Markdown** formats the active note; formatting preserves originals if edits occur during processing or the result exceeds vault limits. Private attachments have a separate multi-file picker and drop zone, available even in an empty vault, with progress and per-file errors. Formatting applies to Markdown notes, not uploaded attachments. This workspace does not implement Notion's block editor or full Obsidian feature parity.

The Notes library contains creation, import, search, and folder filters. The editor labels Markdown source and live preview separately. Open **More tools & backups** for the graph, daily notes, manual sync, downloading a backup, or restoring a JSON backup (which replaces current notes and folders). Attachment filenames download files; **Add to note** inserts a private download link in the open note.

Use **Share note** above an open note to create a separate cloud copy with a short view link, optional edit link, and QR code. **Manage sharing** reopens its controls; management keys sync privately with the vault and are included in JSON backups, so keep backups private. Edit the shared copy through **Open shared document**; later vault edits do not automatically update that copy. Private attachment links and links to other vault notes do not grant recipients access. Deleting a vault note does not revoke its shared copy: delete the shared document in its sharing controls first if needed.

Import areas provide browse buttons, drag-over highlighting, supported formats, and limits. Their design follows the explicit import choices described in [Notion imports](https://www.notion.com/help/import-data-into-notion) and [Obsidian imports](https://help.obsidian.md/import); note-level sharing follows the discoverability pattern in [Notion sharing](https://www.notion.com/help/sharing-and-permissions).

Notes deleted from the vault move to recoverable Trash and keep their IDs and sharing shortcuts. Trash notes count toward the existing limits. Restore them from the vault sidebar. Duplicate creates a new private note without inheriting share ownership. Copy wiki link creates a stable [[id:note-id|label]] reference. Existing unambiguous wiki links are converted to stable references when their target is renamed or moved; code examples stay unchanged. Folder moves into their own descendants are rejected. These fields extend the existing JSON vault payload; no SQL migration is required. Older deployed clients should not write vaults after this update, because they do not understand Trash.

Notes sync to account-scoped Neon storage after a short idle period. Focus the window or choose **Sync now** to fetch changes from another device. Concurrent changes are rejected rather than overwritten: download the local backup, then load the cloud version and merge manually. Pending changes are cached separately per Google account in this browser. This is not end-to-end encrypted; someone with access to the browser profile can read its cached data. Existing local Studio drafts are not uploaded automatically.

Limits: 500 notes, 200 folder paths, 100,000 characters per note, and 1.5 MB per vault. Attachments use the private `mailmark-vault` Neon bucket with account-specific keys, up to 2 MB per file and a 100-file upload check per account. Attachment links require sign-in and are not public sharing links. Backups contain notes/folders only; download attachments separately. Free sync uses the project's shared Neon Free allowance, not unlimited storage. Obsidian plugins, Canvas, and automatic conflict merging are not supported.

Run `node scripts/setup-vault.js` to apply the additive schema. Declare/provision the bucket through `neon.ts`, then set server-only `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, and `AWS_REGION` on the application host. Existing Google authentication and `DATABASE_URL` are reused. `node --test test/vault.test.js` checks validation, links, and API authorization/conflicts. `scripts/verify-vault.cjs` exercises synthetic authenticated storage and removes its own test records.

## Exports and appearance

- Word downloads are real `.docx` files with editable text, tables, code paragraphs, hyperlinks, native equations, and embedded Mermaid diagram images. This is a Markdown conversion, so arbitrary HTML styling is not reproduced in Word.
- Serverless deployments include MathJax's dynamically loaded runtime files through Next.js output tracing; these are required for Word equations.
- PDF first uses installed Chrome or Edge for selectable text and page-aware printing. Set `CHROME_PATH` if the browser is installed elsewhere. If a server browser is unavailable, browser PDF generation is used; very long documents fall back to the print dialog (choose Save as PDF).
- Print, standalone HTML, PDF, and Word use a readable light document presentation regardless of the application theme. Browser PDF clones retain the export palette so bold text stays readable on white paper. The editor and reader support both light and dark mode, including syntax highlighting and diagrams.
- Markdown and standalone HTML downloads are also available. Rich copy requires clipboard permission and a secure origin (`localhost` or HTTPS).
- The React workspace bundles CodeMirror, Markdown rendering, Mermaid, KaTeX, fonts, compression, and QR generation. QR generation does not send the document to another service. Exported HTML/PDF includes math styles and fonts. Remote images still need to be publicly reachable. The retained legacy HTML interface has its original CDN dependencies.
- Drafts are saved in this browser only. Storage restrictions show a save warning; download important work as Markdown for a portable backup.

## Google Drive setup

Select **Sign in > Continue with Google** in the top bar. Google opens in the same tab, avoiding popup blockers. MailMark verifies the Google identity and keeps a seven-day session in an encrypted, HttpOnly, SameSite cookie (Secure on HTTPS). OAuth uses state, PKCE, and an ID-token nonce. The client secret and refresh token are never exposed to client JavaScript. Signing out removes the browser session and file previews, without deleting local drafts or Google files. Other open tabs refresh their account state when focused.

Open **My files > Google Drive**, **Account > My Google Drive files**, or **Tools > Google Drive files**, then **Connect Google Drive**. File permission is requested separately from identity login. Select **Choose from Google Drive** to authorize existing files using Google's Picker. The list contains files accessible through `drive.file`, including uploaded and selected files, not the entire Drive. Short-lived access tokens are provided only to authenticated same-origin requests and held in browser memory for direct Google API operations; the server refreshes them as needed. Reconnect if Google revokes permission. Account details links to Google's permissions management to revoke access.

Local drafts and history remain device-local, shared between users of this browser. Signing in does not enable automatic sync or cloud backup. Google login uses the primary `AUTH_URL` origin; alternate deployment aliases direct users there. Browser storage is separate between the old and new domains, so download drafts on the old domain and import them on the new one if needed.

**Share** is enabled when Google reports permission to share the file. Enter a specific recipient's Google email and explicitly select **Share and send invitation**. The app creates a `user` permission with `reader` access and asks Google to send an invitation; it does not create public links or change existing permissions. Manage/removal of permissions remains in Google Drive. Recipients can open Google's invitation or sign in to MailMark and select the shared file in Picker. Workspace policies can restrict sharing.

The expanded file viewer renders Markdown with diagrams/math, highlights source files (including TypeScript and SCSS), previews HTML in an isolated frame with scripts and remote resources blocked, converts DOCX locally, and uses the browser's PDF viewer. Google Docs/Sheets/Slides/Drawings are exported through the authenticated Drive API as PDF for preview. Common images/audio/video are supported. Legacy `.doc`, archives, and other unsupported formats offer download/Open in Drive. Previews are limited to 20 MB; browser PDF/media support and Word conversion fidelity vary. No private files are sent to third-party document-viewer services.

**Format with Prettier** supports JS/TS, JSON, CSS/SCSS/Less, HTML, Markdown, YAML, and GraphQL (up to 1 MB of source). It changes only the local preview; download the formatted copy to keep it. Email Studio's **Format** also uses Prettier, with strict HTML whitespace sensitivity. Parse errors are shown and preserve the original text.

Picker requires `NEXT_PUBLIC_GOOGLE_PICKER_API_KEY`, a browser API key in the same Cloud project as the OAuth client. Enable **Google Picker API**. Restrict the key to **Google Picker API** and allow website referrers `https://mailmark-studio.vercel.app/*` **and `https://docs.google.com/*`** (Google Picker's iframe origin). Add localhost referrers only if testing locally. The app derives the Picker project number from the OAuth client ID prefix. Public configuration values require a redeploy when changed.

Drive is optional. Users connect their own Google account, upload any file type directly from the browser into their own Drive storage, and browse files uploaded through MailMark. Uploads use resumable sessions and 8 MB chunks with progress and cancellation. A failed upload shows an error; refresh the file list before retrying. Google storage quotas still apply.

The app requests `openid`, `email`, and `profile` for identity, and `https://www.googleapis.com/auth/drive.file` when connecting Drive, not access to the user's entire Drive. File bytes travel directly between the browser and Google. Markdown/text files can be imported as a new local document, leaving existing drafts unchanged.

Public legal disclosures are available at [Privacy Policy](https://mailmark-studio.vercel.app/privacy) and [Terms of Service](https://mailmark-studio.vercel.app/terms). Enter the privacy-policy URL in Google Auth Platform Branding before publishing; the terms URL may also be added. These pages describe current application behavior and should be reviewed by the service operator for accuracy and applicable legal requirements before public launch.

To enable Google sign-in:

1. In [Google Cloud Console](https://console.cloud.google.com/), create/select a project and enable **Google Drive API**.
2. Configure **Google Auth Platform** branding, audience, and data access. Add identity scopes and `drive.file`. Supply your support contact and the required public homepage/privacy policy information. While the app is in Testing, add the Google accounts allowed to test it; publish the consent configuration when ready for public users and complete any verification Google requests. Google's Testing mode can expire Drive refresh permissions after seven days.
3. Use an OAuth client with application type **Web application**. Add `https://mailmark-studio.vercel.app` to **Authorized JavaScript origins** and **exactly** `https://mailmark-studio.vercel.app/api/auth/callback/google` to **Authorized redirect URIs**. For local development add `http://localhost:3000` and `http://localhost:3000/api/auth/callback/google` separately. The callback must match `AUTH_URL`.
4. Set Vercel Production variables: `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, server-only `GOOGLE_CLIENT_SECRET`, `AUTH_URL=https://mailmark-studio.vercel.app`, a random server-only `AUTH_SECRET` of at least 32 characters, and `NEXT_PUBLIC_GOOGLE_PICKER_API_KEY`. Keep `AUTH_SECRET` stable; rotating it signs existing sessions out. **Never put secrets into a `NEXT_PUBLIC_` variable.** Use separate local credentials/settings as needed.
5. Redeploy. Open **Sign in**, complete Google consent, check the account menu after reloading, connect Drive, choose or upload a small file, preview it, and sign out. A `redirect_uri_mismatch` means step 3 is incomplete. Automated tests mock Google responses; they do not validate the Cloud console settings or a real user's consent.

The server uses Google's authentication library for code exchange, verified ID tokens, and refresh, and iron-session for encrypted sessions. No database or mandatory account is required for the local editor. Real consent, Google permissions, and storage quotas must be verified with the configured Google Cloud project.

## Validate

```powershell
npm test
npm run typecheck
npm run build
```

The Node test suite additionally covers additive workspace migration, folder cycles and name collisions, trash/restore with history and sharing metadata, stale-tab writes, malformed/unknown storage, backup import with reference remapping, vault reference preservation, and mocked email authorization/input/error handling. No SMTP messages are delivered. The suite covers typed document loading, short links and capability separation, revision conflicts and write guards, rate limits, safe service errors, snapshot/legacy links, checklist mapping, shared outline IDs, library persistence and management-key isolation, reader failures, isolated persistence, export validation, and the generated Word archive. Neon transport and Google responses are mocked; real database persistence and OAuth configuration require the manual checks above. Tests create their own temporary legacy storage and never send email.

Implementation findings, acceptance criteria and verification limits are tracked in [docs/implementation-plan.md](docs/implementation-plan.md). There is currently no lint script or ESLint configuration; TypeScript checks and Node regressions are the available automated code checks.
