import type { Metadata } from 'next';
import './globals.css';
import { SessionProvider } from '@/components/session';
import OfflineKeeper from '@/components/offline-keeper';
import SiteHeader from '@/components/site-header';

export const metadata: Metadata = {
  title: 'FOLIO — Read. Publish. Exchange. Grow.',
  description: 'An independent digital knowledge ecosystem built around verified rights and protected reading.'
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><a className="skip" href="#content">Skip to content</a><SessionProvider><OfflineKeeper /><SiteHeader /><div id="content">{children}</div></SessionProvider></body></html>;
}
