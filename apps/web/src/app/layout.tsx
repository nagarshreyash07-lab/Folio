import type { Metadata } from 'next';
import './globals.css';
import { SessionProvider } from '@/components/session';
import SiteHeader from '@/components/site-header';

export const metadata: Metadata = {
  title: 'FOLIO — Read. Publish. Exchange. Grow.',
  description: 'An independent digital knowledge ecosystem built around verified rights and protected reading.'
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><SessionProvider><SiteHeader />{children}</SessionProvider></body></html>;
}
