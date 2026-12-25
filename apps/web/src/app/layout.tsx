import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FOLIO — Read. Publish. Exchange. Grow.',
  description: 'An independent digital knowledge ecosystem built around verified rights and protected reading.'
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
