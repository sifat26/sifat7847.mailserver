'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Cloud, FolderOpen, LoaderCircle, LogIn, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { Button } from './ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown-menu';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import type { GoogleAccount } from '@/hooks/use-google-account';

export default function AccountMenu({ account, onFiles }: { account: GoogleAccount; onFiles: () => void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const user = account.session?.user;
  const initials = user?.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  const otherOrigin = account.session?.authOrigin && typeof window !== 'undefined' && window.location.origin !== account.session.authOrigin;

  return <>
    {user ? <DropdownMenu>
      <DropdownMenuTrigger asChild><Button ref={trigger} variant="ghost" size="sm" aria-label={`Account: ${user.name}`} className="px-1.5">
        <span className="grid size-6 place-items-center rounded-full border border-accent-line bg-accent-soft text-[10px] font-semibold text-primary">{initials}</span>
        <span className="hidden max-w-24 truncate lg:inline">{user.name}</span><ChevronDown className="hidden size-3 sm:block" />
      </Button></DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <div className="space-y-1 px-2 py-2"><p className="truncate text-sm font-medium">{user.name}</p><p className="truncate text-xs text-muted-foreground">{user.email}</p>
          <p className="flex items-center gap-1 pt-1 text-[10px] text-primary"><ShieldCheck className="size-3" />Verified Google account</p></div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onFiles}><FolderOpen className="size-4" />My Google Drive files</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setOpen(true)}><UserRound className="size-4" />Account details</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={account.busy} onSelect={() => void account.signOut()}><LogOut className="size-4" />Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu> : <Button ref={trigger} variant="secondary" size="sm" onClick={() => setOpen(true)} aria-label="Sign in to your account" disabled={account.loading}>
      {account.loading ? <LoaderCircle className="spinning size-3.5" /> : <LogIn className="size-3.5" />}<span className="hidden sm:inline">Sign in</span>
    </Button>}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-md" onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus(); }}>
      <DialogHeader><DialogTitle>{user ? 'Your account' : 'Your workspace, with Google Drive'}</DialogTitle>
        <DialogDescription>{user ? 'Manage your connection and files.' : 'Sign in to access your Google Drive files. Writing and sharing are available without an account.'}</DialogDescription></DialogHeader>
      {user && <div className="flex items-center gap-3 rounded-lg border border-border p-3">
        <span className="grid size-10 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-primary">{initials}</span>
        <div className="min-w-0"><p className="truncate text-sm font-medium">{user.name}</p><p className="truncate text-xs text-muted-foreground">{user.email}</p></div>
      </div>}
      <div className="space-y-3 rounded-lg bg-elevated p-3 text-sm">
        <p className="flex items-start gap-2"><Cloud className="mt-0.5 size-4 shrink-0 text-primary" /><span>Upload to your Drive, preview files, and share with specific people.</span></p>
        <p className="text-xs leading-relaxed text-muted-foreground">Drafts and version history stay in this browser. Signing in does not sync or back up local documents. File access is limited to uploads and files you choose.</p>
      </div>
      {account.error && <p role="alert" className="text-sm text-destructive">{account.error}</p>}
      {otherOrigin ? <Button asChild><a href={account.session?.authOrigin}>Continue on MailMark Studio</a></Button> : user ? <>
        <Button onClick={() => { setOpen(false); onFiles(); }}><FolderOpen className="size-4" />{account.session?.driveConnected ? 'Open my files' : 'Connect Google Drive'}</Button>
        <Button variant="ghost" disabled={account.busy} onClick={() => void account.signOut()}><LogOut className="size-4" />Sign out of this browser</Button>
      </> : <Button disabled={account.busy || account.loading} onClick={() => void account.signIn()}>
        {account.busy ? <LoaderCircle className="spinning size-4" /> : <LogIn className="size-4" />}{account.busy ? 'Opening Google...' : 'Continue with Google'}
      </Button>}
      <p className="text-center text-[11px] text-muted-foreground">{user ? 'Signing out keeps your local drafts and Drive files.' : 'Google handles your password. MailMark never receives it.'}</p>
      <nav aria-label="Legal information" className="flex justify-center gap-4 text-xs">
        <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="py-1 text-muted-foreground underline underline-offset-4 hover:text-primary">Privacy policy</Link>
        <Link href="/terms" target="_blank" rel="noopener noreferrer" className="py-1 text-muted-foreground underline underline-offset-4 hover:text-primary">Terms</Link>
      </nav>
      {user && <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer" className="text-center text-xs text-primary underline underline-offset-4">Manage or revoke Google permissions</a>}
    </DialogContent></Dialog>
  </>;
}
