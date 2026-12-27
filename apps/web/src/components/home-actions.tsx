'use client';

import Link from 'next/link';
import { useSession } from './session';

export default function HomeActions() {
  const { user } = useSession();
  const isAdmin = user?.roles.some((role) => ['ADMINISTRATOR', 'SUPER_ADMINISTRATOR'].includes(role));

  if (!user) return <div className="actions">
    <Link className="primary" href="/catalogue">Explore publications</Link>
    {user === null && <Link className="secondary" href="/register">Join FOLIO</Link>}
  </div>;

  return <>
    <p role="status">Signed in as <strong>{user.email}</strong>.</p>
    <div className="actions">
      <Link className="primary" href="/me/library">My library</Link>
      <Link className="secondary" href="/author">{user.roles.includes('AUTHOR') ? 'Author workspace' : 'Become an author'}</Link>
      {isAdmin && <Link className="secondary" href="/admin/reviews">Review &amp; publish</Link>}
      <Link className="secondary" href="/catalogue">Explore publications</Link>
    </div>
  </>;
}
