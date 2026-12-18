import type { CategoryId, RecordingFull, RecordingMeta, Settings } from './types';
import { DEFAULT_ORDER } from './categories';

const DB_NAME = 'subconscious';
const STORE = 'recordings';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => {
          resolve(req.result);
          db.close();
        };
        t.onerror = () => {
          reject(t.error);
          db.close();
        };
        t.onabort = () => {
          reject(t.error);
          db.close();
        };
      }),
  );
}

export async function saveRecording(rec: RecordingFull): Promise<void> {
  await tx('readwrite', (s) => s.put(rec));
}

export async function getRecording(id: CategoryId): Promise<RecordingFull | undefined> {
  return (await tx('readonly', (s) => s.get(id))) as RecordingFull | undefined;
}

export async function deleteRecording(id: CategoryId): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}

export async function listRecordingMetas(): Promise<RecordingMeta[]> {
  const all = (await tx('readonly', (s) => s.getAll())) as RecordingFull[];
  return all.map(({ blob: _blob, ...meta }) => meta);
}

// ---------- Textes et réglages (localStorage) ----------

const TEXTS_KEY = 'subconscious.texts.v1';
const SETTINGS_KEY = 'subconscious.settings.v1';

export function loadTexts(): Partial<Record<CategoryId, string>> {
  try {
    return JSON.parse(localStorage.getItem(TEXTS_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function saveTexts(texts: Partial<Record<CategoryId, string>>): void {
  try {
    localStorage.setItem(TEXTS_KEY, JSON.stringify(texts));
  } catch {
    /* stockage plein ou indisponible */
  }
}

export function defaultSettings(): Settings {
  const included = {} as Record<CategoryId, boolean>;
  DEFAULT_ORDER.forEach((id) => (included[id] = true));
  return {
    order: [...DEFAULT_ORDER],
    included,
    loopMode: 'all',
    shuffle: false,
    volume: 0.6,
    gapSec: 4,
    sleepMinutes: 0,
    inputDeviceId: '',
    teleprompterSpeed: 38,
    teleprompterFont: 30,
  };
}

export function loadSettings(): Settings {
  const base = defaultSettings();
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
    const merged: Settings = { ...base, ...raw, included: { ...base.included, ...(raw.included ?? {}) } };
    // garde l'ordre cohérent même si des catégories ont changé
    const known = new Set(DEFAULT_ORDER);
    const order = (merged.order ?? []).filter((id) => known.has(id));
    DEFAULT_ORDER.forEach((id) => {
      if (!order.includes(id)) order.push(id);
    });
    merged.order = order;
    return merged;
  } catch {
    return base;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function hashText(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return String(h);
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}
