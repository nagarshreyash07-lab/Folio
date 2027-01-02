'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/api';
import Avatar from './avatar';

export default function PhotoPicker({ userId, name }: { userId: string; name: string }) {
  const [version, setVersion] = useState(() => Date.now());
  const [note, setNote] = useState('');
  async function run(work: () => Promise<unknown>, done: string) {
    setNote('Saving…');
    try { await work(); setVersion(Date.now()); setNote(done); } catch (e) { setNote((e as Error).message); }
  }
  // Centre-crop to 256px and re-encode, which also drops location data.
  async function upload(file: File) {
    const image = await createImageBitmap(file);
    const side = Math.min(image.width, image.height);
    const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
    canvas.getContext('2d')!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256);
    const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Could not read that photo.'))), 'image/jpeg', 0.85));
    const body = new FormData();
    body.append('avatar', blob, 'avatar.jpg');
    await apiRequest('/profile/me/avatar', { method: 'POST', body });
  }
  return <div className="photo-picker">
    <Avatar userId={userId} name={name} version={version} size={88} />
    <label>Profile photo <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(() => upload(f), 'Photo saved.'); e.target.value = ''; }} /></label>
    <button type="button" onClick={() => void run(() => apiRequest('/profile/me/avatar', { method: 'DELETE' }), 'Photo removed.')}>Remove photo</button>
    <p role="status">{note}</p>
  </div>;
}
