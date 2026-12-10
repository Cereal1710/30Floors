import { DEFAULT_SETTINGS } from '../config';
import { GameState, SettingsState } from '../types';

const SAVE_KEY = 'tang30_save_v1';
const SETTINGS_KEY = 'tang30_settings_v1';

let memorySaveFallback: string | null = null;
let memorySettingsFallback: string | null = null;
export let storageWarning = false;

function readStorage(key: string, fallback: string | null): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    storageWarning = true;
    return fallback;
  }
}

function writeStorage(key: string, value: string, onFallback: (v: string) => void): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    storageWarning = true;
    onFallback(value);
    return false;
  }
}

export function saveGame(state: GameState): boolean {
  const serialized = JSON.stringify(state);
  return writeStorage(SAVE_KEY, serialized, (v) => {
    memorySaveFallback = v;
  });
}

export function loadGame(): GameState | null {
  const raw = readStorage(SAVE_KEY, memorySaveFallback);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || parsed.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function hasSavedGame(): boolean {
  return loadGame() !== null;
}

export function clearSavedGame(): void {
  memorySaveFallback = null;
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}

export function loadSettings(): SettingsState {
  const raw = readStorage(SETTINGS_KEY, memorySettingsFallback);
  if (!raw) {
    return {
      ...DEFAULT_SETTINGS,
      bindings: { ...DEFAULT_SETTINGS.bindings }
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<SettingsState>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      bindings: {
        ...DEFAULT_SETTINGS.bindings,
        ...(parsed.bindings ?? {})
      }
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      bindings: { ...DEFAULT_SETTINGS.bindings }
    };
  }
}

export function saveSettings(settings: SettingsState): void {
  writeStorage(SETTINGS_KEY, JSON.stringify(settings), (v) => {
    memorySettingsFallback = v;
  });
}
