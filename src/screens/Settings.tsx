import { categoryName } from '../categories';
import { formatDuration } from '../db';
import { IconCheck, IconDown, IconUp } from '../icons';
import { useApp } from '../store';
import type { LoopMode } from '../types';

const SLEEP_OPTIONS = [
  { v: 0, label: 'Aucun' },
  { v: 30, label: '30 min' },
  { v: 60, label: '1 h' },
  { v: 120, label: '2 h' },
  { v: 240, label: '4 h' },
  { v: 480, label: '8 h' },
];

const LOOP_OPTIONS: { v: LoopMode; label: string }[] = [
  { v: 'all', label: 'Tout en boucle' },
  { v: 'one', label: 'Une note' },
  { v: 'once', label: 'Une fois' },
];

export function Settings() {
  const { settings, updateSettings, metas } = useApp();

  function move(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= settings.order.length) return;
    const order = [...settings.order];
    [order[index], order[j]] = [order[j], order[index]];
    updateSettings({ order });
  }

  return (
    <div className="screen">
      <div>
        <h2 className="hero-title">Réglages</h2>
        <p className="hero-sub">Playlist et lecture</p>
      </div>

      <h3 className="section-title">Playlist</h3>
      <div className="cat-list">
        {settings.order.map((id, i) => {
          const meta = metas.get(id);
          const on = settings.included[id];
          return (
            <div className="order-row" key={id}>
              <button
                className={`check ${on ? 'on' : ''}`}
                role="checkbox"
                aria-checked={on}
                aria-label={`Inclure ${categoryName(id)}`}
                onClick={() => updateSettings({ included: { ...settings.included, [id]: !on } })}
              >
                <IconCheck size={18} />
              </button>
              <div className="order-name">
                {categoryName(id)}
                <small>{meta ? formatDuration(meta.duration) : 'Pas enregistrée'}</small>
              </div>
              <button className="mini-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Monter">
                <IconUp size={18} />
              </button>
              <button className="mini-btn" onClick={() => move(i, 1)} disabled={i === settings.order.length - 1} aria-label="Descendre">
                <IconDown size={18} />
              </button>
            </div>
          );
        })}
      </div>

      <h3 className="section-title">Lecture</h3>
      <div className="segmented" role="group" aria-label="Mode de boucle">
        {LOOP_OPTIONS.map((o) => (
          <button key={o.v} className={settings.loopMode === o.v ? 'on' : ''} onClick={() => updateSettings({ loopMode: o.v })}>
            {o.label}
          </button>
        ))}
      </div>

      <div className="card switch-row">
        <span>Ordre aléatoire</span>
        <button className={`switch ${settings.shuffle ? 'on' : ''}`} role="switch" aria-checked={settings.shuffle} aria-label="Ordre aléatoire" onClick={() => updateSettings({ shuffle: !settings.shuffle })} />
      </div>

      <div className="card field">
        <div className="field-head">
          <span>Volume</span>
          <span>{Math.round(settings.volume * 100)} %</span>
        </div>
        <input type="range" min={0.05} max={1} step={0.05} value={settings.volume} onChange={(e) => updateSettings({ volume: Number(e.target.value) })} aria-label="Volume" />
      </div>

      <div className="card field">
        <div className="field-head">
          <span>Silence entre deux notes</span>
          <span>{settings.gapSec} s</span>
        </div>
        <input type="range" min={0} max={30} step={1} value={settings.gapSec} onChange={(e) => updateSettings({ gapSec: Number(e.target.value) })} aria-label="Silence entre deux notes" />
      </div>

      <h3 className="section-title">Minuteur d’arrêt</h3>
      <div className="segmented" role="group" aria-label="Minuteur d’arrêt">
        {SLEEP_OPTIONS.map((o) => (
          <button key={o.v} className={settings.sleepMinutes === o.v ? 'on' : ''} onClick={() => updateSettings({ sleepMinutes: o.v })}>
            {o.label}
          </button>
        ))}
      </div>
      <p className="hint">Le minuteur démarre quand tu lances la lecture.</p>

      <div className="card">
        <p className="hint" style={{ color: 'var(--text)', fontWeight: 600, marginBottom: 6 }}>Lecture toute la nuit</p>
        <p className="hint">
          Pour éviter qu’Android coupe la lecture écran éteint, ouvre les réglages du téléphone, Applications, Subconscious, Batterie, et choisis « Sans restriction ». Autorise aussi les notifications : la lecture en cours y apparaît.
        </p>
      </div>
    </div>
  );
}
