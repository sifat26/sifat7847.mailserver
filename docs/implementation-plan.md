# MailMark Studio implementation plan

Updated: 2026-12-10. No deployment or real email delivery is authorized for validation.

## Repository and inspection

- Existing working tree is heavily modified, with the Next.js application and tests untracked. Preserve all pre-existing work; do not reset or replace the project.
- Next.js 16.5 App Router, React 19, TypeScript, Tailwind 4, CodeMirror, Zustand; Pages API routes adapt the Express export/legacy-mail backend.
- Routes: / workspace; /vault account vault; /s/[id] cloud shares; /share/[id] and /viewer legacy/snapshot reading; /privacy and /terms.
- Device drafts and version history use localStorage (md_studio_library), with legacy draft compatibility. Google sign-in does not sync these drafts.
- Google OAuth uses PKCE/state/nonce and encrypted session cookies. Google Drive is optional. Neon shares use separate owner/edit capabilities and revision checks. The account-scoped Neon vault uses optimistic revisions and a browser recovery cache. Attachments use private S3 storage.
- Deployment: Vercel Next.js, optional server-only Neon, OAuth, email and S3 settings. Do not read or print secrets from .env.
- Read installed Next.js guides for client/server components, error handling and Pages API routes before code changes.
- Browser inspection attempted: computer/browser access host unavailable. Visual desktop/mobile and real OAuth/cloud journeys remain unverified. Local HTTP and isolated regression tests will be used.

## Verified defects vs enhancements

Verified from source:
1. Email endpoint accepts unauthenticated arbitrary sends using the operator's SMTP account; wildcard CORS is enabled. Block unauthorized sends before transport creation.
2. Local document deletion permanently discards content/history. Vault note deletion also discards notes.
3. Ctrl/Cmd+S always announces success, even after storage failure; no retry action or unload protection exists for failed local saves.
4. Local hydration treats malformed/unreadable library storage as a fresh start and immediately writes defaults over it.
5. Vault folder rename permits destination paths beneath the source; title/path links do not survive note rename/move.

Enhancements: the local workspace has a flat document list with no folders, favorites, recents, breadcrumbs or trash. Existing editing, reader, exports, email composition, sharing and Drive workflows must remain available.

## Implementation sequence and acceptance criteria

### P0 — Protect sending and saved work
- [x] Require same-origin authenticated, operator-authorized email sending; deny legacy bypass; validate recipients/headers/size and return safe errors. Mock transport in tests, never deliver mail.
- [x] Make save/retry status truthful; retain failed edits in memory; warn before closing unsaved work.
- [x] Preserve malformed/unreadable storage and offer recovery/export rather than overwriting it.

### P1 — Complete the device workspace
- [x] Add stable-ID nested folders, safe create/rename/move, document moves/duplication, favorites and recents.
- [x] Soft-delete documents and folders; restore IDs, history and sharing metadata; exclude trash from editor/search/palette.
- [x] Provide accessible folder and move dialogs, search over title/content, keyboard-friendly native controls, breadcrumbs, responsive navigation and useful empty states.
- [x] Add stable-ID internal document links and backlinks where useful, retaining existing Markdown/export behavior.
- [x] Migrate existing drafts additively under the same library key; keep IDs, content, history and management keys. No automatic cloud upload.

### P2 — Harden the existing vault
- [x] Reject invalid descendant folder moves and preserve internal wiki references on rename/move.
- [x] Add recoverable note deletion without changing the database schema (JSON payload extension).
- [x] Enforce valid size/title limits before sync; preserve edits on failure.

### Validation
- [x] Run baseline and final Node regression suite, TypeScript checks and production build. No lint script currently exists; record this explicitly.
- [x] Add meaningful tests for migrations, trash/restore, invalid moves, stable references, failed saves/recovery and sending authorization/validation.
- [x] Run local HTTP smoke checks against the production build. Browser UI verification is blocked by the unavailable host; do not claim visual verification.

## Remaining production checks

Real OAuth/Drive consent, SMTP delivery, Neon/S3 persistence, deployed output and desktop/mobile visual/accessibility testing require their respective connected environments. Review operational email limits, database monitoring/backups and legal disclosures before release. Do not provision storage, run live-data scripts, send mail or deploy as part of this task.

## Completed implementation and verification

- Implemented nested device folders with stable IDs, create/rename/move guards, duplicate, favorite/recent filters, title/content search, document/folder Trash and restore, breadcrumbs, internal Markdown ID links and backlinks. The library uses native buttons/lists with accessible Radix menus/dialogs; the outline is collapsible. Mobile editing avoids a narrow split pane; input sizing and reduced-motion support were added.
- Preserved the existing local key, original IDs/content/history/share metadata; added version 2 organization metadata. Hydration is read-only for existing libraries, persisting migration on the next edit/save. Malformed, unreadable and future-version libraries are protected against writes. Stale-tab saves fail with recovery instructions. This detects competing writes but does not provide cross-tab merging or cloud sync.
- Added truthful saving/saved/error feedback, retry, close protection, full JSON workspace export/import, collision recovery with reference remapping, and in-memory preservation of failed email drafts across composer navigation. Backup import retains current work and recovers colliding documents as separate copies. Backups include private management keys and require private handling.
- Added operator-authorized email API using the existing encrypted Google session and same-origin checks. The configured allowlist defaults to MAIL_USER. Blocked direct legacy send access; removed wildcard CORS; added recipient/header/size validation and safe delivery errors. No real mail was sent.
- Vault notes now soft-delete and restore under the existing JSON payload; duplicates do not inherit sharing keys. Folder operations use accessible dialogs and reject descendant moves. Wiki links retain references through title/path changes, and Copy wiki link creates an ID reference. Validation prevents invalid/oversized writes before sync; cache failures remain visible. No SQL migration, provisioning or cloud-data modification was performed.
- Updated README, optional environment example and privacy disclosures to describe actual storage, recovery, Trash and mail authorization behavior.

Validation results:

- Baseline: 40 tests passed before changes.
- Final: npm test — 53 tests passed, zero failures. Added regressions cover migration, tree cycles/collisions, Trash with history and management-key preservation, save failure/retry, stale tabs, read-only hydration, malformed/future storage, backup reference remapping, backlinks, pending email navigation, vault links and sending guards. SMTP transport and external APIs are mocked.
- npm run typecheck — passed.
- npm run build — passed (Next.js 16.5.0 / Turbopack), including TypeScript, prerendering and API route generation.
- No lint script or ESLint configuration exists, so no lint result is claimed.
- Local production server at temporary port 3210: /, /vault, /privacy, /terms, /api/health and /api/export/styles returned 200; CSS asset returned 200. GET /api/send and /send returned 405. /api/vault and /api/vault-files returned explicit 503 responses under the current local Google-auth configuration; live account access is unverified. No authenticated state-changing production HTTP requests were made.
- Read-only live homepage check: 200 and expected MailMark Studio title. Browser tool failed before opening a tab: browser access host unavailable. No visual screenshot, responsive browser, keyboard-dialog or real account journey verification is claimed.
- Production build was started directly through the installed Next CLI for the smoke check because this environment's npm argument forwarding rejected npm start -- --port 3210.

## Remaining priorities and release limits

1. Restore browser tooling and exercise desktop/mobile editing, nested menus/dialog focus, Trash restore, backup recovery and internal links end to end. Do screen-reader/keyboard and visual contrast checks on actual rendered pages.
2. Configure/verify Google OAuth, SMTP authorized sender list, Neon and private attachment storage in a non-production environment. Verify real cross-device revision conflicts, auth sign-in/out, Drive previews and export fallbacks. Real delivery requires a separately authorized test; none was attempted.
3. Deploy only after operator review. Older deployed clients do not understand Trash metadata; ensure refreshed clients use the new payload behavior. Existing local drafts remain device-only; their links require the same library. Vault JSON changes are additive and do not need SQL changes.
4. Trash has no permanent-purge control or automatic expiry in this change, so it continues to consume browser/vault storage; vault limits include Trash. A later reviewed retention/purge workflow should include explicit confirmation and backup guidance. No automatic conflict merge was added.
5. Follow-up production hardening: centralize vault sync/cache state outside the large UI component, add durable operator send throttling/monitoring, review legacy public export/share abuse limits, and validate backup/restore operations against realistic large libraries. The local snapshot comparison guards normal stale-tab writes, not an atomic multi-tab transaction.

No deployment, real emails, schema setup or live cloud mutations occurred. All original working-tree changes were retained.

Repository hygiene: git diff --check reports four pre-existing trailing-whitespace lines in public/index.html, which this task did not edit. Existing dependency/lockfile changes and untracked application files remain intact; nothing was staged or committed.
