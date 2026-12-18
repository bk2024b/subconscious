import { useEffect, useRef, useState } from 'react';
import type { CategoryId } from '../types';
import { categoryName } from '../categories';
import { countWords, formatDuration, getRecording, hashText } from '../db';
import { IconBack, IconMic, IconPause, IconPlay, IconRedo, IconTrash } from '../icons';
import { Waveform } from '../components';
import { useApp } from '../store';

export function Category({ id }: { id: CategoryId }) {
  const { texts, setText, metas, back, go, removeRecording } = useApp();
  const text = texts[id] ?? '';
  const meta = metas.get(id);
  const words = countWords(text);
  const minutes = words / 140;
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);

  function onChange(value: string) {
    setText(id, value);
    setSaving(true);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => setSaving(false), 700);
  }

  function stopPreview() {
    audioRef.current?.pause();
    audioRef.current = null;
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setPreviewing(false);
  }

  useEffect(() => () => {
    window.clearTimeout(saveTimer.current);
    stopPreview();
  }, []);

  async function togglePreview() {
    if (previewing) return stopPreview();
    const rec = await getRecording(id);
    if (!rec) return;
    urlRef.current = URL.createObjectURL(rec.blob);
    const a = new Audio(urlRef.current);
    a.onended = stopPreview;
    audioRef.current = a;
    setPreviewing(true);
    try {
      await a.play();
    } catch {
      stopPreview();
    }
  }

  async function doDelete() {
    stopPreview();
    await removeRecording(id);
    setConfirmDelete(false);
  }

  const textChanged = meta && hashText(text) !== meta.textHash;

  return (
    <div className="screen">
      <div className="topbar">
        <button className="icon-btn" onClick={back} aria-label="Retour">
          <IconBack />
        </button>
        <h1>{categoryName(id)}</h1>
      </div>

      <textarea
        className="editor"
        value={text}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Écris ou colle ton texte ici…"
        aria-label={`Texte de ${categoryName(id)}`}
      />
      <div className="meta-row">
        <span>
          {words} mot{words > 1 ? 's' : ''} · environ {minutes < 0.1 ? '0' : minutes.toFixed(1).replace('.', ',')} min à voix haute
        </span>
        <span className={saving ? '' : 'saved'}>{saving ? 'Enregistrement…' : 'Sauvegardé'}</span>
      </div>

      <button className="cta rec" onClick={() => go({ name: 'record', id })} disabled={words === 0}>
        <IconMic size={22} />
        {meta ? 'Réenregistrer avec le prompteur' : 'Enregistrer avec le prompteur'}
      </button>
      {words === 0 && <p className="hint">Écris d’abord ton texte pour activer le prompteur.</p>}

      {meta && (
        <div className="card rec-card">
          <div className="rec-row">
            <button className="icon-btn" onClick={togglePreview} aria-label={previewing ? 'Pause' : 'Écouter'}>
              {previewing ? <IconPause size={20} /> : <IconPlay size={20} />}
            </button>
            <Waveform peaks={meta.peaks} />
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatDuration(meta.duration)}</span>
          </div>
          {textChanged && <p className="hint" style={{ color: '#ffc46b' }}>Le texte a changé depuis cet enregistrement. Réenregistre pour qu’ils correspondent.</p>}
          {confirmDelete ? (
            <div className="confirm-bar">
              <span>Supprimer cet enregistrement ?</span>
              <button onClick={() => setConfirmDelete(false)}>Annuler</button>
              <button onClick={doDelete} style={{ color: '#ff8fa3' }}>Supprimer</button>
            </div>
          ) : (
            <div className="rec-actions">
              <button className="pill-btn" onClick={() => go({ name: 'record', id })}>
                <IconRedo size={18} /> Réenregistrer
              </button>
              <button className="pill-btn danger" onClick={() => setConfirmDelete(true)}>
                <IconTrash size={18} /> Supprimer
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
