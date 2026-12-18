import { useEffect, useState } from 'react';
import { categoryName } from '../categories';
import { formatDuration } from '../db';
import { IconLoop, IconLoopOne, IconMoon, IconNext, IconPause, IconPlay, IconPrev, IconShuffle, IconTimer } from '../icons';
import { usePlayer, player } from '../player';
import { useApp } from '../store';
import type { LoopMode } from '../types';

const SLEEP_STEPS = [0, 30, 60, 120, 240, 480];

function sleepLabel(min: number): string {
  if (min === 0) return 'Minuteur';
  if (min < 60) return `${min} min`;
  return `${min / 60} h`;
}

function formatRemaining(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

const LOOP_NEXT: Record<LoopMode, LoopMode> = { all: 'one', one: 'once', once: 'all' };
const LOOP_LABEL: Record<LoopMode, string> = { all: 'Tout en boucle', one: 'Une note en boucle', once: 'Une seule fois' };

export function Player() {
  const { settings, updateSettings, metas } = useApp();
  const st = usePlayer();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!st.sleepEndsAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [st.sleepEndsAt]);

  const active = st.currentId !== null;
  const progress = st.duration > 0 ? Math.min(1, st.position / st.duration) : 0;
  const total = st.queue.length;
  const pos = st.currentId ? st.queue.indexOf(st.currentId) + 1 : 0;

  function cycleSleep() {
    const i = SLEEP_STEPS.indexOf(settings.sleepMinutes);
    const next = SLEEP_STEPS[(i + 1) % SLEEP_STEPS.length];
    updateSettings({ sleepMinutes: next });
    player.setSleepMinutes(next);
  }

  let sub = 'Prêt à lire tes notes vocales';
  if (st.loading) sub = 'Chargement…';
  else if (st.inGap) sub = 'Silence avant la note suivante';
  else if (active) sub = `Note ${pos} sur ${total}`;
  else if (metas.size === 0) sub = 'Aucune note enregistrée';

  const LoopIcon = settings.loopMode === 'one' ? IconLoopOne : IconLoop;
  const sleepActive = st.sleepEndsAt !== null || settings.sleepMinutes > 0;

  return (
    <div className="screen player-screen">
      <div className="orb-wrap">
        <div className={`orb ${st.playing ? 'playing' : ''}`}>
          <IconMoon size={64} />
        </div>
      </div>

      <div style={{ width: '100%' }}>
        <h2 className="now-name">{st.currentId ? categoryName(st.currentId) : 'Subconscious'}</h2>
        <p className="now-sub">{sub}</p>
        {st.error && <p className="error" style={{ marginTop: 8 }}>{st.error}</p>}
      </div>

      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${progress * 100}%` }} />
        </div>
        <div className="times">
          <span>{formatDuration(st.position)}</span>
          <span>{st.duration > 0 ? formatDuration(st.duration) : '–:––'}</span>
        </div>
      </div>

      <div className="transport">
        <button className="round-btn" onClick={() => void player.prev()} disabled={!active} aria-label="Précédent">
          <IconPrev size={24} />
        </button>
        <button className="play-big" onClick={() => void player.toggle()} aria-label={st.playing ? 'Pause' : 'Lecture'} disabled={metas.size === 0}>
          {st.playing ? <IconPause size={32} /> : <IconPlay size={32} />}
        </button>
        <button className="round-btn" onClick={() => void player.next()} disabled={!active} aria-label="Suivant">
          <IconNext size={24} />
        </button>
      </div>

      <div className="toggles">
        <button className="chip on" onClick={() => updateSettings({ loopMode: LOOP_NEXT[settings.loopMode] })} aria-label={`Mode : ${LOOP_LABEL[settings.loopMode]}`}>
          <LoopIcon size={18} />
          {LOOP_LABEL[settings.loopMode]}
        </button>
        <button className={`chip ${settings.shuffle ? 'on' : ''}`} onClick={() => updateSettings({ shuffle: !settings.shuffle })} aria-pressed={settings.shuffle}>
          <IconShuffle size={18} />
          {settings.shuffle ? 'Aléatoire' : 'Dans l’ordre'}
        </button>
        <button className={`chip ${sleepActive ? 'on' : ''}`} onClick={cycleSleep}>
          <IconTimer size={18} />
          {st.sleepEndsAt ? `Arrêt dans ${formatRemaining(st.sleepEndsAt - now)}` : sleepLabel(settings.sleepMinutes)}
        </button>
      </div>
    </div>
  );
}
