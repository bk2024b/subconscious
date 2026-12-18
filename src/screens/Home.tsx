import { CATEGORIES } from '../categories';
import { CategoryIcon, IconPlayer } from '../icons';
import { formatDuration, hashText } from '../db';
import { useApp } from '../store';
import { player } from '../player';

export function Home() {
  const { metas, texts, go, goTab } = useApp();
  const recorded = metas.size;

  async function playAll() {
    await player.start();
    goTab({ name: 'player' });
  }

  return (
    <div className="screen">
      <div>
        <h2 className="hero-title">Subconscious</h2>
        <p className="hero-sub">
          {recorded === 0 ? '8 catégories à enregistrer avec ta voix' : `${recorded} sur 8 catégories enregistrées`}
        </p>
      </div>

      <div className="cat-list">
        {CATEGORIES.map((c) => {
          const meta = metas.get(c.id);
          const changed = meta && hashText(texts[c.id] ?? '') !== meta.textHash;
          let status = 'Pas encore enregistrée';
          let cls = 'cat-status';
          if (meta) {
            status = `Enregistrée · ${formatDuration(meta.duration)}`;
            cls += ' done';
          }
          if (changed) {
            status = 'Texte modifié depuis l’enregistrement';
            cls = 'cat-status warn';
          }
          return (
            <button key={c.id} className="cat-card" onClick={() => go({ name: 'category', id: c.id })}>
              <span className="cat-ico">
                <CategoryIcon id={c.id} size={24} />
              </span>
              <span className="cat-body">
                <div className="cat-name">{c.name}</div>
                <div className={cls}>{status}</div>
              </span>
            </button>
          );
        })}
      </div>

      <button className="cta" onClick={playAll} disabled={recorded === 0}>
        <IconPlayer size={22} />
        Tout lire
      </button>
      {recorded === 0 && <p className="hint">Enregistre au moins une catégorie pour lancer la lecture.</p>}
    </div>
  );
}
