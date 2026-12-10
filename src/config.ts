import { Difficulty, KeyBindings, SettingsState } from './types';

export const LOGICAL_WIDTH = 480;
export const LOGICAL_HEIGHT = 270;
export const TILE_SIZE = 16;

// Building layout: Main 30 floors (1..30) + Roof (31)
export const MIN_FLOOR = 1;
export const MAX_FLOOR = 30;
export const ROOF_FLOOR = 31;
export const ZOMBIE_MAX_FLOOR = 28; // Zombies cannot enter Floors 29 or 30
export const FLOOR_TILES_WIDTH = 44; // 44 * 16 = 704 px wide per floor
export const FLOOR_HEIGHT_PX = 64; // vertical spacing between floors in world space
export const STAIRS_TILE_X = 21; // central staircase shaft (tiles 21..22)

// Right-side Hotel building: 20 floors (1..20) + Survivor Base Roof (21), connected at Floor 12
export const BRIDGE_FLOOR = 12;
export const HOTEL_OFFSET_TILES = 52; // 8-tile skybridge gap (tiles 44..51)
export const HOTEL_TILES_WIDTH = 44; // 704 px wide
export const HOTEL_MAX_FLOOR = 20;
export const HOTEL_ROOF_FLOOR = 21;
export const HOTEL_STAIRS_TILE_X = HOTEL_OFFSET_TILES + 21; // tile 73
export const HOTEL_LOCKER_COUNT = 8;
export const HOTEL_LOCKER_SLOTS = 120;
export const SURVIVOR_BASE_MAX = 15;
export const WORLD_TOTAL_TILES_WIDTH = HOTEL_OFFSET_TILES + HOTEL_TILES_WIDTH;
export const STREET_MIN_X = -560;
export const POLICE_CAR_X = -430;
export const HOTEL_F1_LOCKED_DOOR_X = HOTEL_OFFSET_TILES * TILE_SIZE + 12;

// 16-color palette from design doc section 11.2
export const PALETTE = {
  bgDarkest: '#0f0e17',
  bgDark: '#1b1a2a',
  wall: '#2e2c47',
  wallLight: '#4a4766',
  detailLight: '#7b789c',
  textSub: '#b8b5d1',
  textMain: '#f2f0ff',
  moss: '#2d6a4f',
  cleanWater: '#74c69d',
  water: '#3a86ff',
  wood: '#8d6e4a',
  woodLight: '#c9a66b',
  danger: '#e63946',
  warning: '#ff9f1c',
  warmLight: '#ffd166',
  zombieGreen: '#6a994e'
} as const;

export const MAX_DAYS = 30;
export const DOOR_MAX_HP: Record<0 | 1 | 2 | 3, number> = {
  0: 100,
  1: 200,
  2: 350,
  3: 500
};

// Time: 06:00 (360) -> 18:00 (1080) evening -> 19:00 (1140) night auto-start
// Real-time rate: ~4 minutes real for 06:00..19:00 (780 game min / 220s = 3.55 game min per real sec)
export const TIME_START_MIN = 360; // 06:00
export const TIME_WARNING_MIN = 1020; // 17:00
export const TIME_SUNSET_MIN = 1080; // 18:00
export const TIME_NIGHT_MIN = 1140; // 19:00
export const GAME_MIN_PER_REAL_SEC = 3.6;

export const PLAYER_BASE_SPEED = 56; // px/s
export const PLAYER_SNEAK_SPEED = 28;
export const PLAYER_RUN_SPEED = 96;

export const NOISE_THRESHOLDS = {
  safe: 30,
  caution: 60,
  high: 85,
  alarm: 86
};

export const DIFFICULTY_MODS: Record<
  Difficulty,
  { label: string; zombieMult: number; lootMult: number; noiseMult: number; spoilMult: number }
> = {
  easy: {
    label: 'Dễ',
    zombieMult: 0.7,
    lootMult: 1.3,
    noiseMult: 0.8,
    spoilMult: 1.0
  },
  normal: {
    label: 'Thường',
    zombieMult: 1.0,
    lootMult: 1.0,
    noiseMult: 1.0,
    spoilMult: 1.0
  },
  hard: {
    label: 'Khó',
    zombieMult: 1.35,
    lootMult: 0.8,
    noiseMult: 1.15,
    spoilMult: 1.5
  }
};

export const DEFAULT_BINDINGS: KeyBindings = {
  left: 'KeyA',
  right: 'KeyD',
  up: 'KeyW',
  down: 'KeyS',
  sneak: 'ShiftLeft',
  run: 'Space',
  interact: 'KeyE',
  flashlight: 'KeyF',
  use: 'KeyQ',
  inventory: 'Tab',
  map: 'KeyM'
};

export const DEFAULT_SETTINGS: SettingsState = {
  sfxVolume: 0.7,
  musicVolume: 0.45,
  subtitles: true,
  colorblindMode: false,
  reduceMotion: false,
  bindings: { ...DEFAULT_BINDINGS }
};
