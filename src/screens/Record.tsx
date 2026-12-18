import { useCallback, useEffect, useRef, useState } from 'react';
import type { CategoryId } from '../types';
import { categoryName } from '../categories';
import { formatDuration, hashText, saveRecording } from '../db';
import { IconBack, IconPause } from '../icons';
import { useApp } from '../store';

type Phase = 'preparing' | 'ready' | 'countdown' | 'recording' | 'paused' | 'saving' | 'error';

const WAVE_BARS = 48;

function pickMime(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c;
  }
  return '';
}

function downsample(raw: number[], n: number): number[] {
  if (raw.length === 0) return Array.from({ length: n }, () => 0.05);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * raw.length) / n);
    const b = Math.max(a + 1, Math.floor(((i + 1) * raw.length) / n));
    let m = 0;
    for (let j = a; j < b && j < raw.length; j++) m = Math.max(m, raw[j]);
    out.push(m);
  }
  const peak = Math.max(...out, 0.0001);
  return out.map((v) => Math.max(0.05, Math.min(1, v / peak)));
}

export function Record({ id }: { id: CategoryId }) {
  const { texts, settings, updateSettings, back, refreshMetas } = useApp();
  const text = texts[id] ?? '';

  const [phase, setPhase] = useState<Phase>('preparing');
  const phaseRef = useRef<Phase>('preparing');
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [count, setCount] = useState(3);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [inputLabel, setInputLabel] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [speed, setSpeed] = useState(settings.teleprompterSpeed);
  const [font, setFont] = useState(settings.teleprompterFont);

  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeRef = useRef('');
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  const activeMsRef = useRef(0);
  const segStartRef = useRef<number | null>(null);
  const peaksRef = useRef<number[]>([]);
  const levelsRef = useRef<number[]>(Array.from({ length: WAVE_BARS }, () => 0));
  const scrollPosRef = useRef(0);
  const countTimerRef = useRef<number | undefined>(undefined);

  const goPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  const releaseMic = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    analyserRef.current = null;
  }, []);

  const openMic = useCallback(
    async (deviceId: string): Promise<void> => {
      releaseMic();
      goPhase('preparing');
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: true,
          },
        });
      } catch (e) {
        if (deviceId) {
          updateSettings({ inputDeviceId: '' });
          return openMic('');
        }
        const name = (e as DOMException)?.name;
        setError(
          name === 'NotAllowedError'
            ? 'Accès au micro refusé. Autorise le micro pour Subconscious dans les réglages Android.'
            : 'Micro introuvable. Vérifie que tes écouteurs sont bien connectés.',
        );
        goPhase('error');
        return;
      }
      streamRef.current = stream;
      setInputLabel(stream.getAudioTracks()[0]?.label || 'Micro par défaut');
      try {
        const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
        setDevices(list);
      } catch {
        setDevices([]);
      }
      try {
        const ctx = new AudioContext();
        void ctx.resume();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        src.connect(analyser);
        ctxRef.current = ctx;
        analyserRef.current = analyser;
      } catch {
        /* pas de visualisation, l'enregistrement reste possible */
      }
      goPhase('ready');
    },
    [goPhase, releaseMic, updateSettings],
  );

  // ouverture du micro + nettoyage
  useEffect(() => {
    void openMic(settings.inputDeviceId);
    return () => {
      window.clearInterval(countTimerRef.current);
      const rec = recRef.current;
      if (rec && rec.state !== 'inactive') {
        rec.ondataavailable = null;
        rec.onstop = null;
        try {
          rec.stop();
        } catch {
          /* ignore */
        }
      }
      releaseMic();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // boucle d'animation : onde en direct, défilement du prompteur, échantillonnage des pics
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastPeak = 0;
    const buf = new Uint8Array(1024);
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;

      let level = 0;
      const analyser = analyserRef.current;
      if (analyser) {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        level = Math.min(1, Math.sqrt(sum / buf.length) * 3.5);
      }
      const levels = levelsRef.current;
      levels.push(level);
      if (levels.length > WAVE_BARS) levels.shift();

      const canvas = canvasRef.current;
      if (canvas) {
        const g = canvas.getContext('2d');
        if (g) {
          const w = canvas.width;
          const h = canvas.height;
          g.clearRect(0, 0, w, h);
          const bw = w / WAVE_BARS;
          for (let i = 0; i < levels.length; i++) {
            const bh = Math.max(4, levels[i] * h);
            g.fillStyle = phaseRef.current === 'recording' ? '#ff5c7a' : '#8b7cff';
            g.globalAlpha = 0.45 + 0.55 * (i / levels.length);
            g.beginPath();
            g.roundRect(i * bw + 2, (h - bh) / 2, bw - 4, bh, 3);
            g.fill();
          }
          g.globalAlpha = 1;
        }
      }

      if (phaseRef.current === 'recording') {
        const el = scrollRef.current;
        if (el) {
          scrollPosRef.current += speedRef.current * dt;
          el.scrollTop = scrollPosRef.current;
        }
        if (now - lastPeak >= 100) {
          peaksRef.current.push(level);
          lastPeak = now;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // chronomètre
  useEffect(() => {
    const t = window.setInterval(() => {
      if (segStartRef.current !== null) {
        setElapsed((activeMsRef.current + performance.now() - segStartRef.current) / 1000);
      }
    }, 200);
    return () => window.clearInterval(t);
  }, []);

  function syncScrollPos() {
    scrollPosRef.current = scrollRef.current?.scrollTop ?? 0;
  }

  function startRecording() {
    const stream = streamRef.current;
    if (!stream) return;
    const mime = pickMime();
    mimeRef.current = mime;
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
    } catch {
      setError("L'enregistrement audio n'est pas disponible sur cet appareil.");
      goPhase('error');
      return;
    }
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    rec.start(1000);
    recRef.current = rec;
    activeMsRef.current = 0;
    segStartRef.current = performance.now();
    peaksRef.current = [];
    setElapsed(0);
    syncScrollPos();
    goPhase('recording');
  }

  function begin() {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    scrollPosRef.current = 0;
    setCount(3);
    goPhase('countdown');
    let n = 3;
    window.clearInterval(countTimerRef.current);
    countTimerRef.current = window.setInterval(() => {
      n -= 1;
      if (n <= 0) {
        window.clearInterval(countTimerRef.current);
        startRecording();
      } else setCount(n);
    }, 1000);
  }

  function pause() {
    const rec = recRef.current;
    if (!rec || segStartRef.current === null) return;
    rec.pause();
    activeMsRef.current += performance.now() - segStartRef.current;
    segStartRef.current = null;
    goPhase('paused');
  }

  function resume() {
    const rec = recRef.current;
    if (!rec) return;
    rec.resume();
    segStartRef.current = performance.now();
    syncScrollPos();
    goPhase('recording');
  }

  function stop() {
    const rec = recRef.current;
    if (!rec) return;
    if (segStartRef.current !== null) {
      activeMsRef.current += performance.now() - segStartRef.current;
      segStartRef.current = null;
    }
    const duration = activeMsRef.current / 1000;
    goPhase('saving');
    rec.onstop = async () => {
      if (duration < 1) {
        setError('Enregistrement trop court. Réessaie.');
        recRef.current = null;
        goPhase('ready');
        return;
      }
      try {
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || mimeRef.current || 'audio/webm' });
        await saveRecording({
          id,
          blob,
          mime: blob.type,
          duration,
          textHash: hashText(text),
          createdAt: Date.now(),
          peaks: downsample(peaksRef.current, 64),
        });
        await refreshMetas();
        back();
      } catch {
        setError("Impossible de sauvegarder l'enregistrement (stockage plein ?).");
        goPhase('error');
      }
    };
    rec.stop();
  }

  function tryLeave() {
    if (phase === 'recording' || phase === 'paused') setConfirmLeave(true);
    else back();
  }

  const live = phase === 'recording';
  const hasChoice = devices.length > 1;

  return (
    <div className="rec-screen">
      <div className="rec-top">
        <button className="icon-btn" onClick={tryLeave} aria-label="Retour">
          <IconBack />
        </button>
        <div className="input-info">
          <strong style={{ color: 'var(--text)', fontSize: 15 }}>{categoryName(id)}</strong>
          {hasChoice && phase === 'ready' ? (
            <select
              value={settings.inputDeviceId}
              onChange={(e) => {
                updateSettings({ inputDeviceId: e.target.value });
                void openMic(e.target.value);
              }}
              aria-label="Micro utilisé"
            >
              <option value="">Micro par défaut</option>
              {devices.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Micro ${i + 1}`}
                </option>
              ))}
            </select>
          ) : (
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {inputLabel ? `Micro : ${inputLabel}` : 'Connexion au micro…'}
            </span>
          )}
        </div>
        <div className={`timer ${live ? 'live' : ''}`}>{formatDuration(elapsed)}</div>
      </div>

      {confirmLeave && (
        <div className="confirm-bar">
          <span>Abandonner cet enregistrement ?</span>
          <button onClick={() => setConfirmLeave(false)}>Continuer</button>
          <button onClick={back} style={{ color: '#ff8fa3' }}>Abandonner</button>
        </div>
      )}

      <div className="prompter">
        <div
          ref={scrollRef}
          className="prompter-scroll"
          style={{ fontSize: font }}
          onTouchEnd={syncScrollPos}
          onScroll={() => {
            if (phaseRef.current !== 'recording') syncScrollPos();
          }}
        >
          {text}
        </div>
        <div className="prompter-focus" />
        {phase === 'countdown' && <div className="countdown">{count}</div>}
      </div>

      <canvas ref={canvasRef} className="wave" width={600} height={96} style={{ height: 48 }} />

      {error && <p className="error">{error}</p>}

      <div className="sliders">
        <label className="slider-field">
          Vitesse de défilement
          <input
            type="range"
            min={8}
            max={120}
            value={speed}
            onChange={(e) => {
              setSpeed(Number(e.target.value));
              updateSettings({ teleprompterSpeed: Number(e.target.value) });
            }}
          />
        </label>
        <label className="slider-field">
          Taille du texte
          <input
            type="range"
            min={20}
            max={48}
            value={font}
            onChange={(e) => {
              setFont(Number(e.target.value));
              updateSettings({ teleprompterFont: Number(e.target.value) });
            }}
          />
        </label>
      </div>

      <div className="rec-controls">
        {phase === 'error' && (
          <button className="cta" style={{ maxWidth: 260 }} onClick={() => void openMic(settings.inputDeviceId)}>
            Réessayer
          </button>
        )}
        {phase === 'ready' && (
          <button className="rec-big" onClick={begin} aria-label="Démarrer l'enregistrement">
            <span className="dot" />
          </button>
        )}
        {(phase === 'recording' || phase === 'paused') && (
          <>
            {phase === 'recording' ? (
              <button className="round-btn" onClick={pause} aria-label="Pause">
                <IconPause size={24} />
              </button>
            ) : (
              <button className="round-btn" onClick={resume} aria-label="Reprendre">
                <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--rec)' }} />
              </button>
            )}
            <button className="rec-big" onClick={stop} aria-label="Terminer l'enregistrement">
              <span style={{ width: 26, height: 26, borderRadius: 6, background: '#fff' }} />
            </button>
            <span style={{ width: 56 }} />
          </>
        )}
        {(phase === 'preparing' || phase === 'saving' || phase === 'countdown') && (
          <p className="hint">{phase === 'saving' ? 'Sauvegarde…' : phase === 'countdown' ? 'Prépare-toi…' : 'Connexion au micro…'}</p>
        )}
      </div>
    </div>
  );
}
