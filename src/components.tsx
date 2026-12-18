import type { ReactNode } from 'react';
import { IconHome, IconPlayer, IconSettings } from './icons';
import { useApp } from './store';
import type { Route } from './types';

export function Waveform({ peaks }: { peaks: number[] }) {
  const bars = peaks.length ? peaks : Array.from({ length: 64 }, () => 0.08);
  return (
    <svg className="wave" viewBox="0 0 128 40" preserveAspectRatio="none" aria-hidden="true">
      {bars.map((p, i) => {
        const h = Math.max(2.5, p * 36);
        return <rect key={i} x={i * 2} y={20 - h / 2} width={1.3} height={h} rx={0.65} fill="#8b7cff" opacity={0.55 + p * 0.45} />;
      })}
    </svg>
  );
}

type Tab = 'home' | 'player' | 'settings';

function activeTab(route: Route): Tab {
  if (route.name === 'player') return 'player';
  if (route.name === 'settings') return 'settings';
  return 'home';
}

export function Nav() {
  const { route, goTab } = useApp();
  const active = activeTab(route);
  const items: { tab: Tab; label: string; icon: ReactNode }[] = [
    { tab: 'home', label: 'Accueil', icon: <IconHome size={22} /> },
    { tab: 'player', label: 'Lecteur', icon: <IconPlayer size={22} /> },
    { tab: 'settings', label: 'Réglages', icon: <IconSettings size={22} /> },
  ];
  return (
    <nav className="nav">
      {items.map((it) => (
        <button
          key={it.tab}
          className={active === it.tab ? 'active' : ''}
          onClick={() => goTab({ name: it.tab })}
          aria-current={active === it.tab ? 'page' : undefined}
        >
          {it.icon}
          {it.label}
        </button>
      ))}
    </nav>
  );
}
