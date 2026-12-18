import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { ForegroundService, Importance } from '@capawesome-team/capacitor-android-foreground-service';
import type { CategoryId, RecordingMeta, Settings } from './types';
import { getRecording } from './db';
import { categoryName } from './categories';

export interface PlayerState {
  playing: boolean;
  loading: boolean;
  inGap: boolean;
  currentId: CategoryId | null;
  position: number;
  duration: number;
  queue: CategoryId[];
  sleepEndsAt: number | null;
  error: string | null;
}

const FG_ID = 1001;
const FG_CHANNEL = 'playback';
// Type de service « mediaPlayback » (valeur Android ServiceType) – absent de l'enum du plugin.
const FG_TYPE_MEDIA_PLAYBACK = 2;

function writeStr(v: DataView, off: number, s: string) {
  for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
}

/** WAV muet : le silence entre deux notes est un vrai flux audio, ce qui garde le téléphone éveillé. */
function silentWavBlob(sec: number): Blob {
  const rate = 8000;
  const n = Math.max(1, Math.floor(rate * sec));
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  writeStr(v, 0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  writeStr(v, 8, 'WAVE');
  writeStr(v, 12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  writeStr(v, 36, 'data');
  v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128);
  return new Blob([buf], { type: 'audio/wav' });
}

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

class PlayerEngine {
  private audio = new Audio();
  private url: string | null = null;
  private listeners = new Set<() => void>();
  private settings: Settings | null = null;
  private metas = new Map<CategoryId, RecordingMeta>();
  private queue: CategoryId[] = [];
  private index = -1;
  private switching = false;
  private phase: 'track' | 'gap' = 'track';
  private pendingIndex = -1;
  private fgRunning = false;
  private fgReady = false;
  private sleepTimeout: number | undefined;
  private token = 0;

  private state: PlayerState = {
    playing: false,
    loading: false,
    inGap: false,
    currentId: null,
    position: 0,
    duration: 0,
    queue: [],
    sleepEndsAt: null,
    error: null,
  };

  constructor() {
    this.audio.preload = 'auto';
    this.audio.addEventListener('timeupdate', () => this.onTime());
    this.audio.addEventListener('ended', () => this.onEnded());
    this.audio.addEventListener('pause', () => this.onPauseEvent());
    this.audio.addEventListener('error', () => {
      if (this.switching) return;
      this.set({ error: "Lecture impossible pour cette note vocale." });
      void this.stop();
    });
    this.setupMediaSession();
  }

  // ---------- abonnement React ----------
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = () => this.state;

  private set(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  // ---------- configuration ----------
  configure(settings: Settings, metas: RecordingMeta[]) {
    this.settings = settings;
    this.metas = new Map(metas.map((m) => [m.id, m]));
    this.audio.volume = settings.volume;
  }

  private buildQueue(): CategoryId[] {
    if (!this.settings) return [];
    const ids = this.settings.order.filter((id) => this.settings!.included[id] && this.metas.has(id));
    return this.settings.shuffle ? shuffled(ids) : ids;
  }

  hasPlayable(): boolean {
    return this.buildQueue().length > 0;
  }

  // ---------- contrôle ----------
  async start(fromId?: CategoryId) {
    if (!this.settings) return;
    let q = this.buildQueue();
    if (fromId && this.metas.has(fromId)) {
      if (!q.includes(fromId)) q = [fromId, ...q];
    }
    if (q.length === 0) {
      this.set({ error: "Aucune note vocale enregistrée à lire." });
      return;
    }
    this.queue = q;
    const idx = fromId ? Math.max(0, q.indexOf(fromId)) : 0;
    const mins = this.settings.sleepMinutes;
    this.set({ error: null, queue: q, sleepEndsAt: mins > 0 ? Date.now() + mins * 60000 : null });
    this.armSleepTimeout();
    await this.startForeground();
    await this.playTrackAt(idx);
  }

  async toggle() {
    if (this.state.playing) {
      await this.pause();
    } else if (this.state.currentId) {
      await this.resume();
    } else {
      await this.start();
    }
  }

  async pause() {
    this.audio.pause();
    this.set({ playing: false });
    await this.stopForeground();
  }

  async resume() {
    if (!this.state.currentId) return this.start();
    await this.startForeground();
    try {
      await this.audio.play();
      this.set({ playing: true, error: null });
    } catch {
      this.set({ error: 'Impossible de reprendre la lecture.' });
    }
  }

  async stop() {
    this.token++;
    this.switching = true;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.releaseUrl();
    this.switching = false;
    this.index = -1;
    this.phase = 'track';
    if (this.sleepTimeout) window.clearTimeout(this.sleepTimeout);
    this.set({
      playing: false,
      loading: false,
      inGap: false,
      currentId: null,
      position: 0,
      duration: 0,
      sleepEndsAt: null,
    });
    await this.stopForeground();
  }

  async next() {
    if (!this.queue.length) return;
    const nextIdx = this.findNextIndex(this.index);
    if (nextIdx >= 0) await this.playTrackAt(nextIdx);
    else if (this.settings?.loopMode === 'all') {
      this.queue = this.buildQueue();
      this.set({ queue: this.queue });
      if (this.queue.length) await this.playTrackAt(0);
    } else await this.stop();
  }

  async prev() {
    if (!this.queue.length) return;
    if (this.audio.currentTime > 3 || this.index <= 0) {
      if (this.index < 0) return;
      await this.playTrackAt(Math.max(0, this.index));
    } else {
      await this.playTrackAt(this.index - 1);
    }
  }

  setSleepMinutes(minutes: number) {
    if (this.sleepTimeout) window.clearTimeout(this.sleepTimeout);
    if (minutes > 0 && (this.state.playing || this.state.currentId)) {
      this.set({ sleepEndsAt: Date.now() + minutes * 60000 });
      this.armSleepTimeout();
    } else {
      this.set({ sleepEndsAt: null });
    }
  }

  // ---------- interne ----------
  private armSleepTimeout() {
    if (this.sleepTimeout) window.clearTimeout(this.sleepTimeout);
    const end = this.state.sleepEndsAt;
    if (!end) return;
    this.sleepTimeout = window.setTimeout(() => this.checkSleep(), Math.max(0, end - Date.now()) + 50);
  }

  private checkSleep(): boolean {
    const end = this.state.sleepEndsAt;
    if (end && Date.now() >= end) {
      void this.stop();
      return true;
    }
    return false;
  }

  private findNextIndex(from: number): number {
    for (let i = from + 1; i < this.queue.length; i++) {
      const id = this.queue[i];
      if (this.settings?.included[id] && this.metas.has(id)) return i;
    }
    return -1;
  }

  private releaseUrl() {
    if (this.url) {
      URL.revokeObjectURL(this.url);
      this.url = null;
    }
  }

  private async playBlob(blob: Blob) {
    this.switching = true;
    this.audio.pause();
    this.releaseUrl();
    this.url = URL.createObjectURL(blob);
    this.audio.src = this.url;
    this.audio.volume = this.settings?.volume ?? 0.6;
    this.switching = false;
    await this.audio.play();
  }

  private async playTrackAt(idx: number) {
    const id = this.queue[idx];
    if (!id) return;
    const token = ++this.token;
    this.phase = 'track';
    this.index = idx;
    this.set({ loading: true, inGap: false, currentId: id, position: 0, error: null });
    try {
      const rec = await getRecording(id);
      if (token !== this.token) return;
      if (!rec) throw new Error('missing');
      this.set({ duration: rec.duration });
      await this.playBlob(rec.blob);
      if (token !== this.token) return;
      this.set({ playing: true, loading: false });
      void this.updateForeground(categoryName(id));
      this.updateMediaSession(id);
    } catch {
      if (token !== this.token) return; // une commande plus récente a pris le relais
      this.set({ loading: false, playing: false, error: 'Impossible de lire cette note vocale.' });
      await this.stop();
    }
  }

  private async playGap(nextIdx: number) {
    const gap = this.settings?.gapSec ?? 0;
    if (gap <= 0) return this.playTrackAt(nextIdx);
    const token = ++this.token;
    this.phase = 'gap';
    this.pendingIndex = nextIdx;
    this.set({ inGap: true, position: 0 });
    try {
      await this.playBlob(silentWavBlob(gap));
      if (token !== this.token) return;
      this.set({ playing: true });
    } catch {
      if (token !== this.token) return;
      await this.playTrackAt(nextIdx);
    }
  }

  private onTime() {
    if (this.checkSleep()) return;
    if (this.phase === 'track') {
      const d = this.audio.duration;
      this.set({
        position: this.audio.currentTime,
        duration: Number.isFinite(d) && d > 0 ? d : this.state.duration,
      });
    }
  }

  private onPauseEvent() {
    if (this.switching || this.audio.ended) return;
    if (this.state.playing && this.audio.duration - this.audio.currentTime > 0.3) {
      // pause venue du système (appel, autre appli…)
      this.set({ playing: false });
    }
  }

  private async onEnded() {
    if (this.switching) return;
    if (this.checkSleep()) return;
    if (this.phase === 'gap') {
      return this.playTrackAt(this.pendingIndex);
    }
    const mode = this.settings?.loopMode ?? 'all';
    if (mode === 'one') return this.playGap(this.index);
    const nextIdx = this.findNextIndex(this.index);
    if (nextIdx >= 0) return this.playGap(nextIdx);
    if (mode === 'all') {
      this.queue = this.buildQueue();
      this.set({ queue: this.queue });
      if (this.queue.length) {
        // première note du nouveau tour
        this.phase = 'gap';
        return this.playGapToStart();
      }
    }
    await this.stop();
  }

  private async playGapToStart() {
    await this.playGap(0);
  }

  // ---------- service au premier plan (Android) ----------
  private async startForeground() {
    if (!Capacitor.isNativePlatform() || this.fgRunning) return;
    try {
      if (!this.fgReady) {
        try {
          await ForegroundService.requestPermissions();
        } catch {
          /* notification refusée : la lecture continue quand même */
        }
        await ForegroundService.createNotificationChannel({
          id: FG_CHANNEL,
          name: 'Lecture',
          description: 'Lecture des notes vocales en arrière-plan',
          importance: Importance.Low,
        });
        this.fgReady = true;
      }
      await ForegroundService.startForegroundService({
        id: FG_ID,
        title: 'Subconscious',
        body: 'Lecture en cours',
        smallIcon: 'ic_stat_subconscious',
        silent: true,
        notificationChannelId: FG_CHANNEL,
        serviceType: FG_TYPE_MEDIA_PLAYBACK as never,
      });
      this.fgRunning = true;
    } catch {
      /* sans service, la lecture reste possible écran allumé */
    }
  }

  private async updateForeground(name: string) {
    if (!this.fgRunning) return;
    try {
      await ForegroundService.updateForegroundService({
        id: FG_ID,
        title: 'Subconscious',
        body: name,
        smallIcon: 'ic_stat_subconscious',
        silent: true,
        notificationChannelId: FG_CHANNEL,
        serviceType: FG_TYPE_MEDIA_PLAYBACK as never,
      });
    } catch {
      /* ignore */
    }
  }

  private async stopForeground() {
    if (!Capacitor.isNativePlatform() || !this.fgRunning) return;
    try {
      await ForegroundService.stopForegroundService();
    } catch {
      /* ignore */
    }
    this.fgRunning = false;
  }

  // ---------- Media Session ----------
  private setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => void this.resume());
    ms.setActionHandler('pause', () => void this.pause());
    ms.setActionHandler('nexttrack', () => void this.next());
    ms.setActionHandler('previoustrack', () => void this.prev());
  }

  private updateMediaSession(id: CategoryId) {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: categoryName(id), artist: 'Subconscious' });
  }
}

export const player = new PlayerEngine();

export function usePlayer(): PlayerState {
  return useSyncExternalStore(player.subscribe, player.getSnapshot);
}
