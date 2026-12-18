import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { CategoryId, RecordingMeta, Route, Settings } from './types';
import { listRecordingMetas, loadSettings, loadTexts, saveSettings, saveTexts, deleteRecording } from './db';
import { player } from './player';

interface AppCtx {
  texts: Partial<Record<CategoryId, string>>;
  setText: (id: CategoryId, text: string) => void;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  metas: Map<CategoryId, RecordingMeta>;
  refreshMetas: () => Promise<void>;
  removeRecording: (id: CategoryId) => Promise<void>;
  route: Route;
  go: (r: Route) => void;
  back: () => void;
  goTab: (r: Route) => void;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp hors provider');
  return c;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [texts, setTexts] = useState(loadTexts);
  const [settings, setSettings] = useState(loadSettings);
  const [metas, setMetas] = useState<Map<CategoryId, RecordingMeta>>(new Map());
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const stackRef = useRef(stack);
  stackRef.current = stack;

  const refreshMetas = useCallback(async () => {
    try {
      const list = await listRecordingMetas();
      setMetas(new Map(list.map((m) => [m.id, m])));
    } catch {
      setMetas(new Map());
    }
  }, []);

  useEffect(() => {
    void refreshMetas();
  }, [refreshMetas]);

  useEffect(() => saveTexts(texts), [texts]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => {
    player.configure(settings, [...metas.values()]);
  }, [settings, metas]);

  const setText = useCallback((id: CategoryId, text: string) => {
    setTexts((t) => ({ ...t, [id]: text }));
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }));
  }, []);

  const removeRecording = useCallback(
    async (id: CategoryId) => {
      await deleteRecording(id);
      await refreshMetas();
    },
    [refreshMetas],
  );

  const go = useCallback((r: Route) => setStack((s) => [...s, r]), []);
  const goTab = useCallback((r: Route) => setStack([r]), []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);

  // Bouton retour Android : remonte la pile, sinon met l'app en arrière-plan (la lecture continue).
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = CapApp.addListener('backButton', () => {
      if (stackRef.current.length > 1) back();
      else void CapApp.minimizeApp();
    });
    return () => {
      void handle.then((h) => h.remove());
    };
  }, [back]);

  const route = stack[stack.length - 1];

  const value = useMemo<AppCtx>(
    () => ({ texts, setText, settings, updateSettings, metas, refreshMetas, removeRecording, route, go, back, goTab }),
    [texts, setText, settings, updateSettings, metas, refreshMetas, removeRecording, route, go, back, goTab],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
