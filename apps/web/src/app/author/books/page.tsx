import Link from 'next/link';
import { BookTable } from '@/components/studio';

export default function Page() {
  return <main className="dashboard-shell"><div className="st-head"><h1>Books</h1><Link className="primary" href="/author/manuscripts">Upload manuscript</Link></div><BookTable /></main>;
}
