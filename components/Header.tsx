'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search, FileText, Home } from 'lucide-react';

interface NavLink {
  href: string;
  label: string;
  icon: typeof Search;
}

const NAV: NavLink[] = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/info', label: 'Info Gain', icon: Search },
  { href: '/clients', label: 'Content', icon: FileText },
];

export function Header() {
  const pathname = usePathname() || '/';

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  return (
    <header className="relative border-b border-zinc-200/70 bg-white/80 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-3 group">
          <div className="relative w-9 h-9 rounded-lg bg-brand-500 flex items-center justify-center shadow-sm shadow-brand-600/30">
            <span className="text-white font-bold text-lg leading-none -mt-0.5">g</span>
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-ink group-hover:text-brand-600 transition-colors">
              GrowthByte · Content Gain
            </div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-zinc-500">Editorial intelligence</div>
          </div>
        </Link>

        <nav className="flex items-center gap-1 p-0.5 bg-zinc-100 border border-zinc-200 rounded-lg">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${
                isActive(href)
                  ? 'bg-white text-ink shadow-sm'
                  : 'text-zinc-500 hover:text-ink'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
