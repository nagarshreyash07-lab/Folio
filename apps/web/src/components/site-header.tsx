'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { wipeOffline } from '@/lib/offline';
import { apiRequest } from '@/lib/api';
import { useSession } from './session';

// Pages that need a signed-in user. The API still enforces every permission itself.
const PRIVATE = ['/me', '/author', '/admin', '/publisher', '/read'];
const within = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

export default function SiteHeader() {
  const path = usePathname();
  const router = useRouter();
  const { user, clear } = useSession();

  useEffect(() => {
    if (user === null && PRIVATE.some((base) => within(path, base))) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [user, path, router]);

  async function signOut() {
    await wipeOffline().catch(() => undefined);
    await apiRequest('/auth/logout', { method: 'POST' }).catch(() => undefined);
    clear();
    router.push('/');
  }

  if (within(path, '/read')) return null;

  const has = (...roles: string[]) => Boolean(user?.roles.some((role) => roles.includes(role)));
  const isAdmin = has('ADMINISTRATOR', 'SUPER_ADMINISTRATOR');
  const canReview = isAdmin || has('REVIEWER');

  let section: [string, string][] = [];
  if (user && within(path, '/me')) section = [['/me', 'Home'], ['/me/library', 'Library'], ['/me/wallet', 'Wallet'], ['/offline', 'Downloads'], ['/me/messages', 'Messages'], ['/me/settings', 'Settings']];
  else if (user && within(path, '/author')) section = [['/author', 'Dashboard'], ['/author/books', 'Books'], ['/author/earnings', 'Earnings']];
  else if (canReview && within(path, '/admin')) section = isAdmin ? [['/admin', 'Dashboard'], ['/admin/reviews', 'Reviews'], ['/admin/payouts', 'Payouts'], ['/admin/refunds', 'Refunds'], ['/admin/reports', 'Reports'], ['/admin/resale', 'Resale'], ['/admin/withdrawals', 'Withdrawals'], ['/admin/disputes', 'Disputes'], ['/admin/activity', 'Activity'], ['/admin/ownership', 'Ownership']] : [['/admin/reviews', 'Reviews']];

  let tabs: [string, string][] = [];
  if (user && within(path, '/me/library')) tabs = [['/me/library', 'Books'], ['/me/library/resales', 'Resales']];
  else if (user && within(path, '/me/wallet')) tabs = [['/me/wallet', 'Coins'], ['/me/wallet/orders', 'Orders']];
  // A parent section stays highlighted on its sub-pages; the two home links only on themselves.
  const current = (href: string) => (path === href || (href !== '/me' && href !== '/author' && href !== '/admin' && within(path, href)) ? 'page' : undefined);

  return <div className="site-header">
    <header className="dashboard-top">
      <Link className="brand" href="/">FOLIO</Link>
      <nav aria-label="Main navigation">
        <Link href="/catalogue">Discover</Link>
        <Link href="/resale-market">Resale market</Link>
        {user === null && <><Link href="/login">Sign in</Link><Link href="/register">Join FOLIO</Link></>}
        {user && <>
          <Link href="/me">My FOLIO</Link>
          <Link href="/author">Publish</Link>
          {canReview && <Link href={isAdmin ? '/admin' : '/admin/reviews'}>Admin</Link>}
          <Link href="/me/notifications">Alerts</Link>
          <button className="text-button" type="button" onClick={() => void signOut()}>Sign out</button>
        </>}
      </nav>
    </header>
    {section.length > 0 && <nav className="section-nav" aria-label="Section navigation">{section.map(([href, label]) => <Link key={href} href={href} aria-current={current(href)}>{label}</Link>)}</nav>}
    {tabs.length > 0 && <nav className="section-nav" aria-label="Tabs">{tabs.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link>)}</nav>}
  </div>;
}
