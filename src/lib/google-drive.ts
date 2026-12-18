export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3/files';

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  canShare?: boolean;
}

async function checked(response: Response): Promise<Response> {
  if (!response.ok) {
    if (response.status === 401) throw new Error('Google file access expired. Refresh the file list or connect Drive again.');
    if (response.status === 403) throw new Error('Google Drive denied access. Check your permissions, storage quota, and Drive API configuration.');
    throw new Error(`Google Drive request failed (${response.status}). Try again.`);
  }
  return response;
}

function parseFile(value: unknown): DriveFile {
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' ||
    !('name' in value) || typeof value.name !== 'string' || !('mimeType' in value) || typeof value.mimeType !== 'string') {
    throw new Error('Google Drive returned invalid file details.');
  }
  return { id: value.id, name: value.name, mimeType: value.mimeType,
    canShare: 'capabilities' in value && !!value.capabilities && typeof value.capabilities === 'object' && 'canShare' in value.capabilities && value.capabilities.canShare === true,
    size: 'size' in value && typeof value.size === 'string' ? value.size : undefined };
}

export async function listDriveFiles(token: string, signal: AbortSignal, pageToken = '') {
  const params = new URLSearchParams({ q: "trashed = false and mimeType != 'application/vnd.google-apps.folder'",
    fields: 'nextPageToken,files(id,name,mimeType,size,capabilities(canShare))', pageSize: '100', orderBy: 'modifiedTime desc' });
  if (pageToken) params.set('pageToken', pageToken);
  const response = await checked(await fetch(`${API}?${params}`, { headers: { Authorization: `Bearer ${token}` }, signal }));
  const result = await response.json();
  if (!Array.isArray(result.files)) throw new Error('Google Drive returned an invalid file list.');
  return { files: result.files.map(parseFile), nextPageToken: typeof result.nextPageToken === 'string' ? result.nextPageToken : '' };
}

export async function uploadDriveFile(file: File, token: string, signal: AbortSignal, progress: (value: number) => void): Promise<DriveFile> {
  const type = file.type || 'application/octet-stream';
  const start = await checked(await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,capabilities(canShare)', {
    method: 'POST', signal, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Upload-Content-Type': type },
    body: JSON.stringify({ name: file.name, mimeType: type, appProperties: { mailmark: 'true' } }),
  }));
  const location = start.headers.get('Location');
  if (!location || new URL(location).origin !== 'https://www.googleapis.com') throw new Error('Google Drive did not return a valid upload session.');
  const chunkSize = 8 * 1024 * 1024;
  let offset = 0;
  do {
    const end = Math.min(offset + chunkSize, file.size);
    const response = await fetch(location, {
      method: 'PUT', signal, headers: { 'Content-Type': type,
        'Content-Range': file.size ? `bytes ${offset}-${end - 1}/${file.size}` : 'bytes */0' },
      body: file.slice(offset, end),
    });
    if (response.status === 200 || response.status === 201) {
      const result = parseFile(await response.json());
      progress(100);
      return result;
    }
    if (response.status !== 308) await checked(response);
    const range = response.headers.get('Range')?.match(/^bytes=0-(\d+)$/);
    const received = range ? Number(range[1]) + 1 : 0;
    if (received <= offset || received > end) throw new Error('Google Drive did not confirm the uploaded chunk. Refresh the file list before trying again.');
    offset = received;
    progress(Math.floor(offset / file.size * 100));
  } while (offset < file.size);
  throw new Error('Google Drive did not confirm the completed upload. Refresh the file list before trying again.');
}

export async function downloadDriveFile(file: DriveFile, token: string, signal: AbortSignal): Promise<Blob> {
  const googleDocument = ['application/vnd.google-apps.document', 'application/vnd.google-apps.spreadsheet', 'application/vnd.google-apps.presentation', 'application/vnd.google-apps.drawing'].includes(file.mimeType);
  const response = await checked(await fetch(`${API}/${encodeURIComponent(file.id)}${googleDocument ? '/export?mimeType=application%2Fpdf' : '?alt=media'}`, {
    headers: { Authorization: `Bearer ${token}` }, signal,
  }));
  return response.blob();
}

export async function driveAccount(token: string, signal: AbortSignal): Promise<string> {
  const response = await checked(await fetch('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)', { headers: { Authorization: `Bearer ${token}` }, signal }));
  const result = await response.json();
  if (typeof result.user?.emailAddress !== 'string') throw new Error('Google did not return the connected account.');
  return result.user.emailAddress;
}

export async function shareDriveFile(id: string, email: string, token: string, signal: AbortSignal): Promise<void> {
  if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email.trim())) throw new Error('Enter a valid recipient email address.');
  await checked(await fetch(`${API}/${encodeURIComponent(id)}/permissions?sendNotificationEmail=true&supportsAllDrives=true`, {
    method: 'POST', signal, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'user', role: 'reader', emailAddress: email.trim() }),
  }));
}
