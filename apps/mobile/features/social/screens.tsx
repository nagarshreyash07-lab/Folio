import React, { useState } from 'react';
import { Alert, AppState } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { Action, Copy, Field, Heading, Loading, Notice, Screen } from '../../ui/components';
import { useSession } from '../auth/session';
import { social, type Connection } from './api';
function confirm(title: string, action: () => void) { Alert.alert(title, 'Continue with this action?', [{ text: 'Cancel', style: 'cancel' }, { text: 'Confirm', onPress: action }]); }
function useActions() {
  const client = useQueryClient(); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function run(fn: () => Promise<unknown>) { if (busy) return; setBusy(true); setError(''); try { await fn(); await client.invalidateQueries({ queryKey: ['social'] }); } catch (e) { setError(e instanceof Error ? e.message : 'Request failed.'); } finally { setBusy(false); } }
  return { busy, error, run };
}
function ErrorState({ error, retry }: { error: unknown; retry: () => void }) { return <><Notice error>{error instanceof Error ? error.message : 'Could not load. Check your connection.'}</Notice><Action title="Retry" onPress={retry} /></>; }
function usePolling() {
  const [focused, setFocused] = useState(false); useFocusEffect(React.useCallback(() => { setFocused(true); return () => setFocused(false); }, [])); const [active, setActive] = useState(AppState.currentState === 'active');
  React.useEffect(() => { const sub = AppState.addEventListener('change', s => setActive(s === 'active')); return () => sub.remove(); }, []);
  return focused && active;
}
export function MessagesScreen() {
  const { user } = useSession(); const poll = usePolling(); const a = useActions(); const [q, setQ] = useState(''); const [search, setSearch] = useState('');
  const list = useQuery({ queryKey: ['social', user?.id, 'connections'], queryFn: social.list, enabled: poll, refetchInterval: poll ? 15000 : false });
  const people = useQuery({ queryKey: ['social', user?.id, 'people', search], queryFn: () => social.people(search), enabled: poll && search.length >= 2 });
  const blocked = useQuery({ queryKey: ['social', user?.id, 'blocked'], queryFn: social.blocked, enabled: poll });
  return <Screen><Heading>Messages</Heading><Field label="Find readers" value={q} onChangeText={setQ} maxLength={80} /><Action title="Search" onPress={() => setSearch(q.trim())} disabled={q.trim().length < 2} />
    {search.length >= 2 && (people.isLoading ? <Loading /> : people.isError ? <ErrorState error={people.error} retry={() => void people.refetch()} /> : people.data?.length ? people.data.map(p => <React.Fragment key={p.userId}><Copy>{p.displayName}</Copy><Action title="Send connection request" disabled={a.busy} onPress={() => confirm('Send request?', () => void a.run(() => social.connect(p.userId)))} /></React.Fragment>) : <Copy>No readers found.</Copy>)}
    <Heading>Connections</Heading>{list.isLoading ? <Loading /> : list.isError ? <ErrorState error={list.error} retry={() => void list.refetch()} /> : !list.data?.length ? <Copy>No connections yet.</Copy> : list.data.map(c => <ConnectionRow key={c.id} c={c} busy={a.busy} run={a.run} />)}
    <Heading>Blocked readers</Heading>{blocked.isError ? <ErrorState error={blocked.error} retry={() => void blocked.refetch()} /> : blocked.data?.length ? blocked.data.map(p => <React.Fragment key={p.userId}><Copy>{p.name}</Copy><Action title="Unblock" disabled={a.busy} onPress={() => confirm('Unblock reader?', () => void a.run(() => social.unblock(p.userId)))} /></React.Fragment>) : <Copy>No blocked readers.</Copy>}
    {a.error ? <Notice error>{a.error}</Notice> : null}</Screen>;
}
function ConnectionRow({ c, busy, run }: { c: Connection; busy: boolean; run: (fn: () => Promise<unknown>) => Promise<void> }) {
  return <><Copy>{c.name} · {c.accepted ? `${c.unread} unread` : c.incoming ? 'Incoming request' : 'Request sent'}</Copy>
    {c.accepted ? <Action title="Open chat" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id, name: c.name } })} /> : c.incoming ? <Action title="Accept request" disabled={busy} onPress={() => void run(() => social.accept(c.id))} /> : null}
    <Action title={c.accepted ? 'Remove connection' : 'Remove request'} secondary disabled={busy} onPress={() => confirm('Remove connection?', () => void run(() => social.remove(c.id)))} />
    <Action title="Block reader" secondary disabled={busy} onPress={() => confirm('Block reader?', () => void run(() => social.block(c.id)))} /></>;
}
export function ChatScreen({ id, name }: { id: string; name: string }) {
  const { user } = useSession(); const poll = usePolling(); const a = useActions(); const [body, setBody] = useState(''); const [reason, setReason] = useState(''); const [details, setDetails] = useState('');
  const connections = useQuery({ queryKey: ['social', user?.id, 'connections'], queryFn: social.list, enabled: poll });
  const chat = useQuery({ queryKey: ['social', user?.id, 'chat', id], queryFn: () => social.messages(id), enabled: poll && !!id, refetchInterval: poll ? 5000 : false });
  const other = connections.data?.find(c => c.id === id);
  return <Screen><Action title="Back" secondary onPress={() => router.back()} /><Heading>{name || 'Chat'}</Heading>
    {chat.isLoading ? <Loading /> : chat.isError ? <ErrorState error={chat.error} retry={() => void chat.refetch()} /> : !chat.data?.length ? <Copy>No messages yet.</Copy> : chat.data.map(m => <Copy key={m.id}>{m.mine ? 'You' : 'Reader'}: {m.body}</Copy>)}
    <Field label="Message" value={body} onChangeText={setBody} multiline maxLength={2000} />
    <Action title="Send" disabled={a.busy || !body.trim() || chat.isError} onPress={() => { const draft = body.trim(); void a.run(async () => { await social.send(id, draft); setBody(''); }); }} />
    {other ? <><Field label="Report reason" value={reason} onChangeText={setReason} maxLength={60} /><Field label="Report details (optional)" value={details} onChangeText={setDetails} maxLength={1000} multiline /><Action title="Report reader" secondary disabled={a.busy || reason.trim().length < 3} onPress={() => confirm('Submit report?', () => void a.run(async () => { await social.report(other.userId, reason.trim(), details.trim()); setReason(''); setDetails(''); Alert.alert('Report submitted'); }))} /></> : null}
    {connections.isError ? <ErrorState error={connections.error} retry={() => void connections.refetch()} /> : null}
    {a.error ? <Notice error>{a.error}</Notice> : null}</Screen>;
}
// Website links are mapped to app screens; anything unknown is not opened.
function destination(href: string | null) {
  if (!href) return null;
  if (href.includes('messages')) return '/messages' as const;
  if (href.includes('library')) return '/library' as const;
  if (href.includes('wallet') || href.includes('orders')) return { pathname: '/commerce' as const, params: { tab: 'wallet' } };
  return null;
}
export function NotificationsScreen() {
  const { user } = useSession(); const poll = usePolling(); const a = useActions(); const [page, setPage] = useState(1);
  const data = useQuery({ queryKey: ['social', user?.id, 'notifications', page], queryFn: () => social.notifications(page), enabled: poll, refetchInterval: poll ? 15000 : false });
  return <Screen><Action title="Back" secondary onPress={() => router.back()} /><Heading>Notifications</Heading>
    {data.isLoading ? <Loading /> : data.isError ? <ErrorState error={data.error} retry={() => void data.refetch()} /> : <><Copy>{data.data?.unreadCount ?? 0} unread</Copy>
    <Action title="Mark all read" disabled={a.busy || !data.data?.unreadCount} onPress={() => void a.run(social.readAll)} />
    {!data.data?.items.length ? <Copy>No notifications.</Copy> : data.data.items.map(n => <React.Fragment key={n.id}><Copy>{n.title}{n.readAt ? '' : ' · Unread'}</Copy><Copy>{n.message}</Copy>{destination(n.href) ? <Action title="Open" onPress={() => { if (!n.readAt) void a.run(() => social.read(n.id)); router.push(destination(n.href)!); }} /> : null}{!n.readAt ? <Action title="Mark read" secondary disabled={a.busy} onPress={() => void a.run(() => social.read(n.id))} /> : null}</React.Fragment>)}
    {page > 1 ? <Action title="Previous" secondary onPress={() => setPage(p => p - 1)} /> : null}{page * (data.data?.pageSize ?? 30) < (data.data?.total ?? 0) ? <Action title="Next" onPress={() => setPage(p => p + 1)} /> : null}</>}{a.error ? <Notice error>{a.error}</Notice> : null}</Screen>;
}
export function SettingsScreen() {
  const { user } = useSession(); const a = useActions(); const poll = usePolling();
  const profile = useQuery({ queryKey: ['social', user?.id, 'profile'], queryFn: social.profile, enabled: poll });
  const sessions = useQuery({ queryKey: ['social', user?.id, 'sessions'], queryFn: social.sessions, enabled: poll });
  const [name, setName] = useState<string | null>(null); const [bio, setBio] = useState<string | null>(null); const [saved, setSaved] = useState(false);
  const displayName = name ?? profile.data?.profile?.displayName ?? ''; const biography = bio ?? profile.data?.profile?.biography ?? '';
  return <Screen><Action title="Back" secondary onPress={() => router.back()} /><Heading>Settings</Heading>
    {profile.isLoading ? <Loading /> : profile.isError ? <ErrorState error={profile.error} retry={() => void profile.refetch()} /> : <><Copy>{profile.data?.email}</Copy><Field label="Display name" value={displayName} onChangeText={v => { setName(v); setSaved(false); }} maxLength={80} /><Field label="Biography" value={biography} onChangeText={v => { setBio(v); setSaved(false); }} maxLength={1200} multiline />
    <Action title="Save profile" disabled={a.busy || displayName.trim().length < 2} onPress={() => void a.run(async () => { await social.update(displayName.trim(), biography); setName(null); setBio(null); setSaved(true); })} />{saved ? <Notice>Profile saved.</Notice> : null}</>}
    <Heading>Active sessions</Heading>{sessions.isLoading ? <Loading /> : sessions.isError ? <ErrorState error={sessions.error} retry={() => void sessions.refetch()} /> : !sessions.data?.length ? <Copy>No sessions.</Copy> : sessions.data.map(s => <React.Fragment key={s.id}><Copy>{s.userAgent || 'Unknown device'}{s.isCurrent ? ' · Current' : ''}</Copy>{!s.isCurrent ? <Action title="Revoke session" secondary disabled={a.busy} onPress={() => confirm('Revoke session?', () => void a.run(() => social.revoke(s.id)))} /> : null}</React.Fragment>)}
    <Action title="Sign out other sessions" secondary disabled={a.busy} onPress={() => confirm('Revoke other sessions?', () => void a.run(social.revokeOthers))} />
    <Action title="Notifications" onPress={() => router.push('/notifications')} /><Copy>FOLIO Android · 0.1.0</Copy>{a.error ? <Notice error>{a.error}</Notice> : null}</Screen>;
}
