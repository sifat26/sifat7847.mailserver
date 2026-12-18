import LZString from 'lz-string';

const PREFIX = 'v2.';
const ITERATIONS = 600000;
const MAX_LENGTH = 100000;

export function isEncryptedSnapshot(href: string): boolean {
  return new URL(href).hash.startsWith(`#doc=${PREFIX}`);
}

function encode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decode(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('Invalid encrypted snapshot. Ask the sender for the complete link.');
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
}

async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (!globalThis.crypto?.subtle) throw new Error('Password protection requires HTTPS or localhost.');
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, material,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptSnapshot(markdown: string, password: string, href: string): Promise<string> {
  if (!markdown.trim() || markdown.length > MAX_LENGTH) throw new Error('Share a document containing 1 to 100,000 characters.');
  if (password.length < 12 || password.length > 256) throw new Error('Use a password or passphrase between 12 and 256 characters.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(PREFIX) },
    await key(password, salt), new Uint8Array(LZString.compressToUint8Array(markdown)));
  const url = new URL('/', href);
  url.searchParams.set('view', 'reader');
  url.hash = `doc=${PREFIX}${encode(salt)}.${encode(iv)}.${encode(new Uint8Array(encrypted))}`;
  return url.href;
}

export async function decryptSnapshot(href: string, password: string): Promise<string> {
  const payload = new URL(href).hash.slice('#doc='.length);
  if (!payload.startsWith(PREFIX) || payload.length > 800000) throw new Error('Invalid encrypted snapshot.');
  if (!password || password.length > 256) throw new Error('Enter the snapshot password.');
  const parts = payload.slice(PREFIX.length).split('.');
  if (parts.length !== 3) throw new Error('This encrypted link is incomplete. Ask the sender for a new link.');
  const [salt, iv, ciphertext] = parts.map(decode);
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) throw new Error('This encrypted link is incomplete.');
  const derivedKey = await key(password, salt);
  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(PREFIX) }, derivedKey, ciphertext);
  } catch {
    throw new Error('The password is incorrect or the link has been changed. Check both and try again.');
  }
  const markdown = LZString.decompressFromUint8Array(new Uint8Array(decrypted));
  if (typeof markdown !== 'string' || !markdown.trim() || markdown.length > MAX_LENGTH) throw new Error('The encrypted document is invalid.');
  return markdown;
}
