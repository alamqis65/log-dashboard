'use client';

import Link from 'next/link';

export default function NavTabs({ active }) {
  return (
    <nav className="nav-tabs" aria-label="Dashboard sections">
      <Link href="/" className={active === 'logs' ? 'active' : ''}>
        Logs
      </Link>
      <Link href="/ai" className={active === 'ai' ? 'active' : ''}>
        AI Requests
      </Link>
    </nav>
  );
}
