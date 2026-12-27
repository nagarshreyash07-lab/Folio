import { apiRequest } from '../../api/client';
const enc = encodeURIComponent;
const base = '/me/connections';
const post = <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const del = (path: string) => apiRequest<{ ok: boolean }>(path, { method: 'DELETE' });
export type Connection = { id: string; userId: string; name: string; bio: string; accepted: boolean; incoming: boolean; unread: number };
export type Person = { userId: string; displayName: string; biography: string | null };
export type Message = { id: string; body: string; mine: boolean };
export type Notification = { id: string; type: string; title: string; message: string; href: string | null; readAt: string | null; createdAt: string };
export type Profile = { id: string; email: string; profile: { displayName: string; biography: string | null } | null };
export type Session = { id: string; isCurrent: boolean; userAgent: string | null; createdAt: string; expiresAt: string };
export const social = {
  list: () => apiRequest<Connection[]>(base), people: (q: string) => apiRequest<Person[]>(`${base}/people?q=${enc(q)}`),
  connect: (userId: string) => post(`${base}`, { userId }), accept: (id: string) => post(`${base}/${enc(id)}/accept`),
  remove: (id: string) => del(`${base}/${enc(id)}`), block: (id: string) => post(`${base}/${enc(id)}/block`),
  blocked: () => apiRequest<{ userId: string; name: string }[]>(`${base}/blocked`), unblock: (id: string) => del(`${base}/blocked/${enc(id)}`),
  messages: (id: string) => apiRequest<Message[]>(`${base}/${enc(id)}/messages`), send: (id: string, body: string) => post(`${base}/${enc(id)}/messages`, { body }),
  report: (id: string, reason: string, details: string) => post(`/me/reports/users/${enc(id)}`, { reason, ...(details ? { details } : {}) }),
  notifications: (page: number) => apiRequest<{ items: Notification[]; unreadCount: number; total: number; pageSize: number }>(`/me/notifications?page=${page}`),
  read: (id: string) => apiRequest(`/me/notifications/${enc(id)}/read`, { method: 'PATCH' }), readAll: () => post('/me/notifications/read-all'),
  profile: () => apiRequest<Profile>('/profile/me'), update: (displayName: string, biography: string) => apiRequest('/profile/me', { method: 'PATCH', body: JSON.stringify({ displayName, biography }) }),
  sessions: () => apiRequest<Session[]>('/auth/sessions'), revoke: (id: string) => post(`/auth/sessions/${enc(id)}/revoke`), revokeOthers: () => post('/auth/sessions/revoke-others'),
};
