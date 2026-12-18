'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check, ChevronDown, ClipboardCopy, Code2, Eye, LoaderCircle, Mail, Monitor, Moon, Send, Smartphone, Sparkles, Trash2, Wand2,
} from 'lucide-react';
import SourceEditor from './source-editor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { useLocalDraft } from '@/hooks/use-local-draft';
import { DEFAULT_EMAIL, EMAIL_SNIPPETS, EMAIL_TEMPLATES, emailTemplate } from '@/lib/email-templates';
import { compileEmailHtml, preheaderText } from '@/lib/email-compiler';
import { errorMessage } from '@/lib/documents';
import { cn } from '@/lib/utils';

export interface EmailSeed { title: string; html: string }

type Device = 'desktop' | 'mobile';
type Notice = (message: string, error?: boolean) => void;

const devices: { id: Device; label: string; icon: typeof Monitor; width: number }[] = [
  { id: 'desktop', label: 'Desktop', icon: Monitor, width: 600 },
  { id: 'mobile', label: 'Mobile', icon: Smartphone, width: 375 },
];

export default function EmailStudio({ theme, seed, onSeedConsumed, notify }: {
  theme: 'light' | 'dark';
  seed: EmailSeed | null;
  onSeedConsumed: () => void;
  notify: Notice;
}) {
  const htmlDraft = useLocalDraft('email_studio_draft', DEFAULT_EMAIL);
  const currentHtml = useRef(htmlDraft.value);
  currentHtml.current = htmlDraft.value;
  const to = useLocalDraft('email_studio_to', '');
  const subject = useLocalDraft('email_studio_subject', 'Welcome aboard');
  const preheader = useLocalDraft('email_studio_preheader', '');
  const emailSaved = htmlDraft.saved && to.saved && subject.saved && preheader.saved;
  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => { if (!emailSaved) { event.preventDefault(); event.returnValue = ''; } };
    const retry = () => { htmlDraft.save(); to.save(); subject.save(); preheader.save(); };
    window.addEventListener('beforeunload', protect);
    window.addEventListener('mailmark-save-email', retry);
    return () => { window.removeEventListener('beforeunload', protect); window.removeEventListener('mailmark-save-email', retry); };
  }, [emailSaved, htmlDraft.value, to.value, subject.value, preheader.value]);
  const [extra, setExtra] = useState(false);
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [device, setDevice] = useState<Device>('desktop');
  const [invert, setInvert] = useState(false);
  const [templates, setTemplates] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [sending, setSending] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [history, setHistory] = useState<{ to: string; subject: string; at: string }[]>([]);
  const preview = useDeferredValue(htmlDraft.value);
  const derivedPreheader = useMemo(() => preheaderText(preview, 'Your message preview appears here.'), [preview]);
  const shownPreheader = preheader.value.trim() || derivedPreheader;
  useEffect(() => {
    try { setHistory(JSON.parse(localStorage.getItem('mail_history') || '[]')); }
    catch (error) { console.warn('Mail history could not be read:', error); }
  }, []);

  useEffect(() => {
    if (!seed || !htmlDraft.ready || !subject.ready) return;
    htmlDraft.update(seed.html);
    subject.update(seed.title);
    onSeedConsumed();
    notify('Document loaded into the email studio.');
  }, [seed, htmlDraft.ready, subject.ready, htmlDraft.update, subject.update, onSeedConsumed, notify]);

  useEffect(() => {
    const documentHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#f4f5fa}iframe{border:0;width:100%;height:100%;display:block}</style></head><body><iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc="${preview.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe></body></html>`;
    const url = URL.createObjectURL(new Blob([documentHtml], { type: 'text/html' }));
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [preview]);

  async function send(recipient: string, test: boolean) {
    if (sending) return;
    const target = recipient.trim();
    if (!target) { notify('Add a recipient email address first.', true); return; }
    if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(target)) { notify('That recipient address does not look valid.', true); return; }
    if (!htmlDraft.value.trim()) { notify('The email body is empty.', true); return; }
    setSending(true);
    try {
      const response = await fetch('/api/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-MailMark-Request': '1' },
        body: JSON.stringify({ to: target, subject: test ? `[TEST] ${subject.value}` : subject.value, html: compileEmailHtml(htmlDraft.value, preheader.value), cc: test ? '' : cc, bcc: test ? '' : bcc }),
        signal: AbortSignal.timeout(60000),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Sending failed (${response.status}).`);
      try {
        const next = [{ to: target, subject: subject.value, at: new Date().toISOString() }, ...history].slice(0, 30);
        localStorage.setItem('mail_history', JSON.stringify(next));
        setHistory(next);
      } catch (error) { console.warn('Mail history could not be saved:', error); }
      notify(test ? `Test email sent to ${target}.` : `Email sent to ${target}.`);
      if (test) { setTestOpen(false); setTestTo(''); }
    } catch (error) { console.error('Email send failed:', error); notify(errorMessage(error), true); }
    finally { setSending(false); }
  }

  async function format() {
    try {
      const original = htmlDraft.value;
      const { formatCode } = await import('@/lib/format-code');
      const formatted = await formatCode(original, 'email.html');
      if (currentHtml.current !== original) throw new Error('The email changed while formatting. Try again.');
      htmlDraft.update(formatted);
      notify('HTML formatted with Prettier.');
    } catch (error) { notify(errorMessage(error), true); }
  }

  async function copyEmailHtml() {
    try {
      const compiled = compileEmailHtml(htmlDraft.value, preheader.value);
      await navigator.clipboard.writeText(compiled);
      notify('Email-ready HTML copied — paste it into any email builder.');
    } catch (error) {
      console.warn('Email HTML copy failed:', error);
      notify(errorMessage(error), true);
    }
  }

  function insert(snippet: string) {
    htmlDraft.update(`${htmlDraft.value}\n${snippet}`);
    notify('Block inserted at the end of the email.');
  }

  return <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-2.5 p-3">
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">
      <span role="status" className={emailSaved ? '' : 'text-destructive'}>{emailSaved ? 'Email draft saved on this device' : 'Email draft could not be saved'}</span>
      {!emailSaved && <><Button variant="outline" size="sm" onClick={() => window.dispatchEvent(new Event('mailmark-save-email'))}>Retry saving</Button><Button variant="outline" size="sm" onClick={() => {
        const url = URL.createObjectURL(new Blob([htmlDraft.value], { type: 'text/html' })); const link = document.createElement('a'); link.href = url; link.download = 'mailmark-email.html'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}>Download HTML backup</Button></>}
      <span className="sm:ml-auto">Sending requires an account authorized by the site owner.</span>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1.5 text-[12.5px] font-semibold tracking-[-0.02em]"><Mail className="size-3.5 text-primary" />Email studio</span>
      <span className="hidden text-[11px] text-muted-foreground sm:inline">Design a responsive email, preview it, then send it.</span>
      <div className="ml-auto flex items-center gap-1.5">
        <Button variant="secondary" size="sm" onClick={() => setTemplates(true)} aria-label="Templates"><Sparkles className="size-3.5" /><span className="hidden sm:inline">Templates</span></Button>
        <Button variant="ghost" size="sm" onClick={format} aria-label="Format HTML"><Wand2 className="size-3.5" /><span className="hidden sm:inline">Format</span></Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" aria-label="Insert content block"><Code2 className="size-3.5" /><span className="hidden sm:inline">Insert</span><ChevronDown className="size-3 opacity-60" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>Content blocks</DropdownMenuLabel>
            {Object.entries(EMAIL_SNIPPETS).map(([name, snippet]) => <DropdownMenuItem key={name} onSelect={() => insert(snippet)}>{name}</DropdownMenuItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { if (window.confirm('Clear the email body?')) htmlDraft.update(''); }}>
              <Trash2 className="size-3.5 text-muted-foreground" />Clear body
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="sm" onClick={() => void copyEmailHtml()} aria-label="Copy email-ready HTML">
          <ClipboardCopy className="size-3.5" /><span className="hidden lg:inline">Copy HTML</span>
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setTestOpen(true)} disabled={sending}>Send test</Button>
        <Button size="sm" onClick={() => void send(to.value, false)} disabled={sending} aria-label="Send email">
          {sending ? <LoaderCircle className="spinning size-3.5" /> : <Send className="size-3.5" />}
          <span className="hidden sm:inline">{sending ? 'Sending…' : 'Send email'}</span>
        </Button>
      </div>
    </div>

    <div className="grid gap-2 rounded-lg border border-border bg-surface p-2.5 sm:grid-cols-2">
      <label className="flex flex-col gap-1">
        <span className="text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase">To</span>
        <Input value={to.value} onChange={(event) => to.update(event.target.value)} placeholder="reader@example.com" type="email" autoComplete="email" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase">Subject line</span>
        <Input value={subject.value} onChange={(event) => subject.update(event.target.value)} placeholder="A short, clear subject" />
      </label>
      <label className="flex flex-col gap-1 sm:col-span-2">
        <span className="flex items-center gap-1.5 text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase">
          Preheader
          <span className="font-normal tracking-normal normal-case text-faint/80">— the preview line inboxes show next to your subject</span>
        </span>
        <Input value={preheader.value} onChange={(event) => preheader.update(event.target.value)} placeholder="Leave blank to auto-generate from the body" maxLength={140} />
      </label>
      {extra && <>
        <label className="flex flex-col gap-1">
          <span className="text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase">Cc</span>
          <Input value={cc} onChange={(event) => setCc(event.target.value)} placeholder="Optional" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase">Bcc</span>
          <Input value={bcc} onChange={(event) => setBcc(event.target.value)} placeholder="Optional" />
        </label>
      </>}
      <button type="button" onClick={() => setExtra(!extra)} className="justify-self-start text-[11px] font-medium text-primary hover:underline sm:col-span-2">
        {extra ? 'Hide Cc and Bcc' : 'Add Cc or Bcc'}
      </button>
    </div>

    <div className="grid min-h-[520px] gap-2 lg:grid-cols-2">
      <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-surface">
        <div className="flex h-8 shrink-0 items-center justify-between border-b border-border px-2.5">
          <span className="flex items-center gap-1.5 text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase"><Code2 className="size-3" />HTML source</span>
          <span className="rounded border border-border px-1 py-px font-mono text-[9px] text-faint">HTML</span>
        </div>
        <div className="min-h-[420px] flex-1 overflow-hidden">
          <SourceEditor value={htmlDraft.value} onChange={htmlDraft.update} theme={theme} language="html" />
        </div>
      </section>

      <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-surface">
        <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-border px-2">
          <span className="flex items-center gap-1.5 pl-0.5 text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase"><Eye className="size-3" />Preview</span>
          <div role="group" aria-label="Preview viewport" className="ml-auto flex items-center gap-0.5 rounded-md bg-elevated p-0.5">
            {devices.map(({ id, label, icon: Icon, width }) => <button key={id} type="button" onClick={() => setDevice(id)} aria-pressed={device === id}
              aria-label={`${label} preview (${width}px)`} title={`${label} · ${width}px`}
              className={cn('inline-flex h-6 items-center gap-1 rounded px-1.5 text-[10px] font-medium transition-colors duration-150 ease-snappy',
                device === id ? 'bg-surface text-foreground' : 'text-muted-foreground hover:text-foreground')}>
              <Icon className="size-3" /><span className="hidden xl:inline">{width}px</span>
            </button>)}
          </div>
          <button type="button" onClick={() => setInvert(!invert)} aria-pressed={invert} aria-label="Simulate dark mode"
            className={cn('grid size-6 place-items-center rounded-md transition-colors duration-150 ease-snappy',
              invert ? 'bg-accent-soft text-primary' : 'text-muted-foreground hover:bg-elevated hover:text-foreground')}><Moon className="size-3" /></button>
          {previewUrl && <Button variant="ghost" size="icon-xs" asChild>
            <a href={previewUrl} target="_blank" rel="noopener noreferrer" aria-label="Open preview in a new tab"><Eye className="size-3" /></a>
          </Button>}
        </div>

        <div className="flex min-h-[420px] flex-1 flex-col overflow-auto bg-elevated/40 p-3">
          <div className="mx-auto w-full" style={{ maxWidth: devices.find((item) => item.id === device)?.width }}>
            <div className="mb-2 rounded-md border border-border bg-surface px-2.5 py-2">
              <div className="flex items-baseline gap-2">
                <span className="truncate text-[11.5px] font-semibold text-foreground">{subject.value.trim() || 'Your subject line'}</span>
                <span className="ml-auto shrink-0 font-mono text-[9px] text-faint">now</span>
              </div>
              <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">{shownPreheader}</p>
              <p className="mt-0.5 truncate text-[9.5px] text-faint">MailMark Studio &lt;no-reply@mailmark.studio&gt;</p>
            </div>
            <div className={cn('overflow-hidden rounded-md border border-border bg-white transition-[max-width] duration-150 ease-snappy', invert && 'invert')}>
              <iframe title="Email preview" srcDoc={preview} sandbox="allow-popups allow-popups-to-escape-sandbox" className="block h-[420px] w-full border-0 bg-white" />
            </div>
          </div>
        </div>
      </section>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5">
      <span className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground"><Check className="size-3 text-success" />Drafts save automatically on this device.</span>
      {history.length > 0 && <span className="text-[10.5px] text-muted-foreground">Last sent to <strong className="font-medium text-foreground">{history[0].to}</strong></span>}
    </div>

    <Dialog open={templates} onOpenChange={setTemplates}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Start from a template</DialogTitle>
          <DialogDescription>Pick a layout, then make it yours. Your current body will be replaced.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.entries(EMAIL_TEMPLATES).map(([key, template]) => <button key={key} type="button"
            onClick={() => { htmlDraft.update(emailTemplate(key as keyof typeof EMAIL_TEMPLATES)); subject.update(template.title); setTemplates(false); notify(`${template.title} template loaded.`); }}
            className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-2.5 text-left transition-colors duration-150 ease-snappy hover:border-primary/40 hover:bg-elevated/60">
            <span className="text-[12px] font-semibold">{template.title}</span>
            <span className="text-[11px] leading-relaxed text-muted-foreground">{template.description}</span>
          </button>)}
        </div>
      </DialogContent>
    </Dialog>

    <Dialog open={testOpen} onOpenChange={setTestOpen}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Send a test email</DialogTitle>
          <DialogDescription>We will send this exact email with a [TEST] subject prefix.</DialogDescription>
        </DialogHeader>
        <label className="flex flex-col gap-1.5">
          <span className="text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase">Recipient</span>
          <Input value={testTo} onChange={(event) => setTestTo(event.target.value)} placeholder="you@example.com" type="email" autoComplete="email" />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setTestOpen(false)}>Cancel</Button>
          <Button size="sm" onClick={() => void send(testTo, true)} disabled={sending}>
            {sending ? <LoaderCircle className="spinning size-3.5" /> : <Send className="size-3.5" />}Send test
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  </div>;
}
