export type CategoryId =
  | 'self'
  | 'objective'
  | 'powers'
  | 'perception'
  | 'godhood'
  | 'creation'
  | 'body'
  | 'others';

export interface Category {
  id: CategoryId;
  name: string;
}

export type LoopMode = 'all' | 'one' | 'once';

export interface Settings {
  order: CategoryId[];
  included: Record<CategoryId, boolean>;
  loopMode: LoopMode;
  shuffle: boolean;
  volume: number; // 0..1
  gapSec: number; // pause entre deux notes
  sleepMinutes: number; // 0 = désactivé
  inputDeviceId: string;
  teleprompterSpeed: number; // px/s
  teleprompterFont: number; // px
}

export interface RecordingMeta {
  id: CategoryId;
  mime: string;
  duration: number; // secondes
  textHash: string;
  createdAt: number;
  peaks: number[]; // 0..1, 64 valeurs
}

export interface RecordingFull extends RecordingMeta {
  blob: Blob;
}

export type Route =
  | { name: 'home' }
  | { name: 'category'; id: CategoryId }
  | { name: 'record'; id: CategoryId }
  | { name: 'player' }
  | { name: 'settings' };
