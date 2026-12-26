'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { useSession } from './session';

// Pages that need a signed-in user. The API still enforces every permission itself.
const PRIVATE = ['/account', '/author', '/admin', '/review', '/library', '/wallet', '/notifications', '/payments', '/publisher', '/read'];
const within = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

export default function SiteHeader() {
  const path = usePathname();
  const router = useRouter();
  const { user, clear } = useSession();

  useEffect(() => {
    if (user === null && PRIVATE.some((base) => within(path, base))) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [user, path, router]);

  async function signOut() {
    await apiRequest('/auth/logout', { method: 'POST' }).catch(() => undefined);
    clear();
    router.push('/');
  }

  if (within(path, '/read')) return null;

  const has = (...roles: string[]) => Boolean(user?.roles.some((role) => roles.includes(role)));
  const isAdmin = has('ADMINISTRATOR', 'SUPER_ADMINISTRATOR');
  const canReview = isAdmin || has('REVIEWER');

  let section: [string, string][] = [];
  if (user && within(path, '/author')) section = [['/author', 'Workspace'], ['/author/manuscripts', 'Manuscripts'], ['/author/licences', 'Rights & licences'], ['/author/publications', 'Publications'], ['/payments/earnings', 'Earnings']];
  else if (user && (within(path, '/account') || within(path, '/payments'))) section = [['/account', 'Profile'], ['/payments/orders', 'My orders'], ['/payments/earnings', 'Earnings'], ...(has('PUBLISHER') ? [['/publisher/profile', 'Publisher profile'] as [string, string]] : [])];
  else if (isAdmin && (within(path, '/admin') || within(path, '/review'))) section = [['/admin', 'Dashboard'], ['/review/licences', 'Review & publish'], ['/admin/resale', 'Resale & coins']];

  return <div className="site-header">
    <header className="dashboard-top">
      <Link className="brand" href="/">FOLIO</Link>
      <nav aria-label="Main navigation">
        <Link href="/catalogue">Discover</Link>
        <Link href="/exchange">Exchange</Link>
        {user === null && <><Link href="/login">Sign in</Link><Link href="/register">Join FOLIO</Link></>}
        {user && <>
          <Link href="/library">Library</Link>
          <Link href="/author">Publish</Link>
          {canReview && <Link href="/review/licences">Review</Link>}
          {isAdmin && <Link href="/admin">Admin</Link>}
          <Link href="/wallet">Wallet</Link>
          <Link href="/notifications">Notifications</Link>
          <Link href="/account">Account</Link>
          <button className="text-button" type="button" onClick={() => void signOut()}>Sign out</button>
        </>}
      </nav>
    </header>
    {section.length > 0 && <nav className="section-nav" aria-label="Section navigation">{section.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link>)}</nav>}
  </div>;
}
