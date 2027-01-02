'use client';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

/** Initial underneath; the photo covers it when there is one. */
export default function Avatar({ userId, name, version = 0, size = 44 }: { userId: string; name: string; version?: number; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
    {name.trim().charAt(0).toUpperCase() || '?'}
    <img key={`${userId}-${version}`} src={`${API}/avatars/${userId}?v=${version}`} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
  </span>;
}
