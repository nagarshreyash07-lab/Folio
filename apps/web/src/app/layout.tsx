import type { Metadata } from 'next';
import './globals.css';
import { SessionProvider } from '@/components/session';
import SiteHeader from '@/components/site-header';

export const metadata: Metadata = {
  title: 'FOLIO — Read. Publish. Exchange. Grow.',
  description: 'An independent digital knowledge ecosystem built around verified rights and protected reading.'
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@500;700&display=swap" /><a className="skip" href="#content">Skip to content</a><SessionProvider><SiteHeader /><div id="content">{children}</div></SessionProvider></body></html>;
}
