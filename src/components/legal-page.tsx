import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowUpRight, FileText, Mail, PenLine, ShieldCheck } from 'lucide-react';

export function LegalPage({ kind, title, intro, children }: {
  kind: 'privacy' | 'terms';
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return <main className="legal-page">
    <div className="legal-shell">
      <header className="legal-topbar">
        <Link href="/" className="legal-brand" aria-label="MailMark Studio home">
          <span className="legal-mark"><PenLine aria-hidden="true" /></span>
          <span>MailMark <span className="legal-brand-light">Studio</span></span>
        </Link>
        <Link href="/" className="legal-back"><ArrowLeft aria-hidden="true" /> Back to workspace</Link>
      </header>

      <div className="legal-heading">
        <span className="legal-kicker">MAILMARK STUDIO <span>/</span> {kind.toUpperCase()}</span>
        <h1>{title}</h1>
        <p className="legal-intro">{intro}</p>
        <p className="legal-updated">Last updated <time dateTime="2026-12-08">December 8, 2026</time></p>
      </div>

      <div className="legal-content">{children}</div>

      <footer className="legal-footer">
        <Link href="/" className="legal-footer-brand"><PenLine aria-hidden="true" /> MailMark Studio</Link>
        <span>Write locally. Share intentionally.</span>
        <nav aria-label="Legal pages">
          <Link aria-current={kind === 'privacy' ? 'page' : undefined} href="/privacy">Privacy</Link>
          <Link aria-current={kind === 'terms' ? 'page' : undefined} href="/terms">Terms</Link>
          <a href="mailto:sifatict26@gmail.com">Contact <ArrowUpRight aria-hidden="true" /></a>
        </nav>
      </footer>
    </div>
  </main>;
}

export function PrivacyContent() {
  return <>
    <section className="legal-callout">
      <ShieldCheck aria-hidden="true" />
      <p><strong>Your writing stays in your browser by default.</strong> MailMark Studio does not upload local drafts just because you edit or sign in. Cloud and email features act only when you choose to use them.</p>
    </section>

    <section>
      <h2>Information and where it lives</h2>
      <div className="legal-feature-list">
        <article><span className="legal-feature-icon"><PenLine aria-hidden="true" /></span><div><h3>Local drafts and preferences</h3><p>Document titles, Markdown, version history, theme and reading preferences, and email-composer drafts are stored in this browser's local storage. They are not synced to a MailMark account. People using the same browser profile share this local workspace, even if they sign in with different Google accounts. Clearing this site's browser data removes these items; download important work for backup.</p></div></article>
        <article><span className="legal-feature-icon"><FileText aria-hidden="true" /></span><div><h3>Snapshots and exports</h3><p>New snapshot links contain a separate copy of the document in the URL fragment, which is not included in the ordinary HTTP request to the site. Anyone holding an unencrypted full link can read it. Password-protected snapshots are encrypted in your browser; their password is not included in the link or sent to MailMark. PDF and Word export can send the title, Markdown, rendered HTML, and diagram images to MailMark's server to generate a download. Browser-based print, Markdown, and HTML exports are generated locally.</p></div></article>
        <article><span className="legal-feature-icon"><FileText aria-hidden="true" /></span><div><h3>Short cloud links</h3><p>Choosing Create short link uploads the title and Markdown to MailMark's Neon Postgres database through the server, with creation/update times, revision, editing preference, and hashed access keys. Later saves update this separate cloud copy. Anyone holding the view link can read and export it; the separate edit link allows saves when editing is enabled. The private management link permits editing, access changes, key replacement, and deletion. These links are unlisted, are not tied to your Google account, and do not provide end-to-end encryption or password protection. Keep them private according to the access they grant.</p><p>Management keys are retained with the creating local draft in this browser, without local-storage encryption. Link keys are carried in URL fragments and sent to MailMark in authorization headers for permission checks; only their hashes are stored in the database. QR codes are generated locally. Link recipients, browser history, and services through which you send links may retain the full links. Sharing writes store a keyed hash of the client IP address, an hourly request count, and a reset time for abuse limits; expired limiter records are removed on the next sharing write.</p></div></article>
        <article><span className="legal-feature-icon"><Mail aria-hidden="true" /></span><div><h3>Email Studio</h3><p>Email drafts and up to 30 recent recipient, subject, and send-time entries are stored in this browser. Explicit Send or Send test actions send the recipient, subject, compiled HTML body, and any supplied CC/BCC or reply-to address to MailMark's server for delivery through its configured Gmail SMTP account. Sending requires a Google account authorized by the site operator; the message is delivered from the configured site mailbox. The delivery provider and recipients may retain the message, including in mailboxes and sent-mail records.</p></div></article>
      </div>
    </section>

    <section>
      <h2>Google sign-in and Drive</h2>
      <p>Google sign-in is optional. MailMark requests <code>openid</code>, <code>email</code>, and <code>profile</code> to verify your identity, display your name and verified email address, and maintain your session using Google's account identifier. MailMark does not receive your Google password. Signing in does not upload existing local Studio drafts. Using Private vault stores notes and folders in Neon under your Google account identifier and automatically syncs your edits. Attachments are stored in a private Neon bucket with account-scoped access. Vault data is not end-to-end encrypted. Unsynced notes are cached in this browser, separately by account but without local encryption; signing out does not erase that cache. Deleted vault notes remain in recoverable Trash in the cloud and browser cache until the stored vault is replaced or removed by the operator; moving to Trash does not revoke separately shared copies. Attachment deletion removes the live attachment; provider backups follow provider retention.</p>
      <p>Drive access is a separate, optional permission. Connecting it requests <code>https://www.googleapis.com/auth/drive.file</code>. This covers files created through the app and files you explicitly choose or authorize through Google Picker, rather than unrestricted access to your Drive. The app uses file identifiers, names, types, sizes, sharing capabilities, and file contents to list, upload, preview, download, format, or import the files you select.</p>
      <p>File uploads, downloads, and native Google document exports travel directly between your browser and Google. Previews and formatting run in the browser without sending private files to an external document-viewer service. Importing a text document saves a separate local draft. Formatting does not overwrite the Drive original. When you explicitly share with a named email address, MailMark asks Google to grant that person reader access and send an invitation; it does not create a public access permission.</p>
      <p>An encrypted, HttpOnly session cookie holds your verified profile and any Drive access and refresh credentials for server-side session processing. On HTTPS it is marked Secure and SameSite=Lax. The session lasts up to seven days after authorization; a temporary OAuth-flow cookie lasts up to ten minutes. Short-lived Drive access tokens are provided to authenticated browser requests and held in memory for direct Google operations. Refresh credentials are not exposed to browser JavaScript.</p>
      <p>Signing out clears this browser's application session and Drive preview state, while keeping local drafts and Google files. It does not revoke Google's permission grant. Revoke access through <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">your Google Account connections</a>. Delete files and remove other people's access in Google Drive. Revocation does not remove copies or exports you or recipients have already kept.</p>
    </section>

    <section>
      <h2>How Google data is used</h2>
      <p>Google user data is used to provide the sign-in and Drive functions you request. MailMark does not sell it, use it for advertising, build advertising profiles, or train general-purpose AI models with it. Transfers are limited to providing these features, such as processing with Google and the hosting provider or sharing a selected file with a recipient you name.</p>
      <p>MailMark Studio's use and transfer of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
    </section>

    <section>
      <h2>Hosting and external resources</h2>
      <p>Vercel hosts the production service and may process ordinary request and security information such as IP addresses, browser details, URLs, timestamps, and errors. Neon stores documents you explicitly upload through short-link sharing. Google processes optional identity, Drive, Picker, and configured email operations. These providers apply their own policies: <a href="https://vercel.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">Vercel Privacy Policy</a>, <a href="https://neon.com/privacy-policy" target="_blank" rel="noopener noreferrer">Neon Privacy Policy</a>, and <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google Privacy Policy</a>.</p>
      <p>Images and other remote resources embedded in documents or email previews can contact their external hosts when loaded. Full snapshot links may also remain in browser history or services through which you share them. QR codes are generated locally. The current workspace has no advertising or third-party analytics integration.</p>
    </section>

    <section>
      <h2>Security, sharing, and retention</h2>
      <p>Production uses HTTPS and encrypted, HttpOnly Google session cookies. MailMark does not encrypt local browser storage. No storage or transmission method guarantees complete security; protect devices, browser profiles, and the links you distribute.</p>
      <p>Local data remains until you delete it or clear this site's browser storage. Signing out does not clear it. Snapshot links are self-contained, cannot be revoked or reliably expired, and can be copied or forwarded. MailMark cannot recover a forgotten snapshot password. Legacy ID-based shares on persistent server installations store a title and document content until the operator removes them; new legacy shares are not stored on Vercel.</p>
      <p>Short cloud shares remain until the owner deletes them with the management link or the operator removes them. Delete shared document removes the live database record and revokes its links. Disabling edits blocks the current edit key; re-enabling allows it again unless replaced. Replacing an edit link revokes previous edit keys while leaving view access available. These actions do not erase recipients' copies or provider backups, which follow provider retention. Deleting a local draft or signing out does not delete its cloud share. Keep the management link for deletion and recovery; Google sign-in cannot recover a lost key. Contact the operator if you need help with a share you can no longer manage.</p>
      <p>The current service does not create a permanent export library or central email-body archive. Word exports are returned as generated downloads; temporary server PDF files are cleaned up after the export attempt. Hosting logs, provider records, support correspondence, recipient copies, and Google files have separate retention, so clearing a local draft or signing out does not delete them. Contact the operator about information held by MailMark; provider-controlled data must also be managed with the provider.</p>
    </section>

    <section>
      <h2>Your choices and contact</h2>
      <p>You can use the editor without signing in, decline optional Drive and send features, delete drafts or browser data, export your documents, sign out, or revoke Google access. For privacy questions or access, correction, or deletion requests concerning data held by MailMark, email <a href="mailto:sifatict26@gmail.com">sifatict26@gmail.com</a>. Support correspondence is used to respond to your request. Do not send passwords, tokens, or private documents unnecessarily.</p>
    </section>

    <section>
      <h2>Changes to this policy</h2>
      <p>Updates will appear here with a revised date. If Google data is used for a materially different purpose, the service will update its disclosure and obtain any required consent before that use.</p>
    </section>

    <section className="legal-note">
      <h2>Service provider</h2>
      <p>MailMark Studio is operated independently by its project maintainer. It is not affiliated with, endorsed by, or operated by Google. Google is a third-party service used for optional sign-in, Drive access, and, when configured, email delivery. Hosting is provided by Vercel.</p>
    </section>
  </>;
}

export function TermsContent() {
  return <>
    <section className="legal-callout">
      <FileText aria-hidden="true" />
      <p><strong>Keep control of your documents.</strong> MailMark is a browser-based Markdown workspace. You decide when to export, create a cloud share or snapshot, connect Drive, or send an email.</p>
    </section>

    <section>
      <h2>Using the service</h2>
      <p>MailMark Studio provides Markdown editing and preview, local document organization, reading and email composition tools, exports, optional Google sign-in and Drive features, and document sharing. Some features depend on your browser, Google account, email configuration, and the availability of hosting or third-party services.</p>
      <p>These terms apply when you use the service. MailMark Studio is operated by its independent project maintainer, who can be contacted at <a href="mailto:sifatict26@gmail.com">sifatict26@gmail.com</a>. You may stop using it at any time. Personal data is handled as explained in the <Link href="/privacy">Privacy Policy</Link>.</p>
      <p>You are responsible for your documents, their accuracy, your browser backups, and choosing appropriate recipients and permissions. Keep passwords for encrypted snapshots separately and securely; MailMark cannot recover a forgotten password.</p>
    </section>

    <section>
      <h2>Your content and permissions</h2>
      <p>You retain ownership of your documents and files. MailMark claims no ownership of them. By choosing an operation, you permit the processing and delivery needed to perform it, such as rendering a preview, generating an export, uploading to your Drive, sharing with your chosen recipient, or sending an email.</p>
      <p>You must have the rights and permissions needed to upload, process, or distribute the content, including permission to use personal information or copyrighted material it contains. Receiving a file or snapshot does not transfer its creator's intellectual property rights.</p>
    </section>

    <section>
      <h2>Local documents, exports, and snapshots</h2>
      <p>Drafts and history are stored in the current browser and are not automatically backed up or synced. Browser data loss, device failure, or clearing site storage may permanently remove them. Download important work for safekeeping.</p>
      <p>Exports are generated from the document you select. PDF and Word export can send document content to the server for processing. Review the <Link href="/privacy">Privacy Policy</Link> for details.</p>
      <p>A snapshot is a separate copy of a document. Anyone who has its link can access an unencrypted snapshot. Password protection helps restrict access, but you are responsible for sharing both the link and password carefully. Snapshot links are self-contained and cannot be revoked by MailMark; anyone who receives them may copy or retain the content.</p>
    </section>

    <section>
      <h2>Short links and shared editing</h2>
      <p>Creating a short link stores a separate copy in Neon's database. Anyone holding the view link can read and export it. A separate edit link allows editing and saving when enabled; the private management link also permits access changes and deletion. These are link-based permissions, not access restricted to named recipients or Google accounts. Protect the links and maintain your own backups. Saved updates appear when readers reopen or reload; this is not a live collaborative editor.</p>
      <p>You authorize storage and processing needed to deliver the shared document. Local changes do not automatically update its cloud copy. Stale saves are rejected so they do not overwrite a newer revision; keep or download unsaved edits before reloading. Cloud shares are not end-to-end encrypted and do not use snapshot passwords. Storage and request limits may apply. Deleting a cloud share revokes live access, but does not remove copies already retained by others or immediately erase provider backups. Losing the management key can prevent you from changing or deleting the share through the app.</p>
    </section>

    <section>
      <h2>Optional Google Drive and email features</h2>
      <p>Google sign-in and Drive are optional. You authorize Google directly and can revoke that permission in your Google Account settings. When connected, use Drive only for files you are authorized to access. Selecting a file, uploading it, or sharing it with a named person requires your action. Google Drive storage, access, and sharing remain subject to Google's terms and controls.</p>
      <p>Keep your Google account and browser session secure. Signing out of MailMark does not delete local drafts, revoke Google's grant, remove Drive files, or undo permissions already given. Google quotas, account eligibility, and Workspace policies may restrict operations. MailMark is not affiliated with or endorsed by Google.</p>
      <p>Email Studio sends a message only when you choose a send action. You must be authorized to send to the addresses entered and must comply with applicable laws and recipients' preferences. You are responsible for the message contents, recipients, CC/BCC, and any consequences of sending.</p>
    </section>

    <section>
      <h2>Acceptable use</h2>
      <p>Do not use MailMark to break the law, infringe others' rights, distribute harmful or malicious content, access files or accounts without permission, disrupt the service, or misuse Google Drive, email, or other connected services. Do not submit content that you do not have the right to use or share.</p>
    </section>

    <section>
      <h2>Availability and responsibility</h2>
      <p>MailMark is provided without a guarantee that it will be uninterrupted, error-free, or suitable for every purpose. Browser behavior, rendering, third-party integrations, and export fidelity can vary. Maintain your own backups of important work and verify generated files before relying on them.</p>
      <p>To the extent permitted by applicable law, the service is provided "as is" without warranties, and the operator is not liable for losses arising from browser data loss, shared copies, third-party service failures, export differences, or delivery and permissions you choose. These terms do not exclude responsibility or limit rights and remedies that cannot legally be excluded.</p>
    </section>

    <section>
      <h2>Changes and contact</h2>
      <p>Features and these terms may change as MailMark develops. Updated terms will be published on this page with a revised date. Continued use after an update takes effect indicates acceptance where applicable law permits.</p>
      <p>Questions about these terms: <a href="mailto:sifatict26@gmail.com">sifatict26@gmail.com</a>.</p>
    </section>

  </>;
}
