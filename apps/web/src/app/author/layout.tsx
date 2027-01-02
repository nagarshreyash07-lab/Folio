import type { ReactNode } from 'react';
import { StudioNav } from '@/components/studio';
import './studio.css';

export default function AuthorLayout({ children }: { children: ReactNode }) {
  return <><StudioNav />{children}</>;
}
