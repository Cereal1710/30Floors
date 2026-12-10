export type ItemCategory =
  | 'food'
  | 'water'
  | 'container'
  | 'medical'
  | 'weapon'
  | 'material'
  | 'tool'
  | 'morale'
  | 'throwable'
  | 'defense'
  | 'story';

export interface ItemUseEffect {
  food?: number;
  water?: number;
  health?: number;
  stamina?: number;
  morale?: number;
  noise?: number;
  infectChance?: number;
  cureInfection?: boolean;
  rechargeBattery?: number;
  installTrap?: boolean;
}

export interface WeaponStats {
  damage: number;
  noise: number;
  cooldown: number;
  range: number;
}

export interface GunStats {
  damage: number;
  noise: number;
  noiseRadius: number;
  cooldown: number;
  range: number;
  ammoItem: string;
  maxTargets?: number;
}

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  stackable: boolean;
  maxStack: number;
  twoHanded: boolean;
  spoilDays?: number | null;
  purifiable?: boolean;
  use?: ItemUseEffect;
  weapon?: WeaponStats;
  gun?: GunStats;
  description: string;
}

export interface ItemStack {
  id: string;
  count: number;
  ageDays?: number;
}

export interface RecipeInput {
  item: string;
  count: number;
  consume?: boolean;
}

export interface RecipeDef {
  id: string;
  name: string;
  result: { item?: string; count?: number; doorUpgrade?: 1 | 2 | 3; restBedUpgrade?: number };
  inputs: RecipeInput[];
  station: 'any' | 'stove' | 'door' | 'floor30';
  time: number; // in-game minutes
  noise: number;
}

export interface LootEntry {
  item: string;
  weight: number;
  min: number;
  max: number;
}

export type LootTables = Record<string, LootEntry[]>;

export type ZombieType = 'shambler' | 'runner' | 'blind';

export interface EnemyDef {
  id: ZombieType;
  name: string;
  hp: number;
  speed: number;
  hearing: number;
  sight: number;
  attack: { damage: number; rate: number; range: number };
  loseTrackSeconds: number;
  color: string;
}

export interface EventDef {
  id: string;
  title: string;
  minDay: number;
  chance: number;
  effects: Array<{ type: string; count?: number; amount?: number }>;
  text: string;
}

export interface NoteDef {
  id: string;
  title: string;
  text: string;
}

export type GamePhase = 'morning' | 'day' | 'evening' | 'night';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type EndingType = 'A' | 'B' | 'C' | 'D';

export type RoomKind =
  | 'home'
  | 'kitchen'
  | 'bedroom'
  | 'bathroom'
  | 'utility'
  | 'locked_vault'
  | 'roof_hatch'
  | 'npc_room'
  | 'hotel_room'
  | 'hotel_warehouse';

export interface RoomData {
  id: string;
  floor: number; // 1..30 (31 = main roof, 21 hotel = survivor base)
  building?: 'main' | 'hotel';
  name: string;
  kind: RoomKind;
  xStart: number; // tile index
  xEnd: number; // tile index (exclusive)
  doorTileX: number; // wall/door boundary tile
  locked: boolean;
  unlockWith?: 'bolt_cutter';
  looted: boolean;
  loot: ItemStack[];
  noteId?: string;
}

export type ZombieAIState = 'idle' | 'investigate' | 'look' | 'chase' | 'attack';

export interface ZombieState {
  uid: number;
  type: ZombieType;
  x: number;
  y: number;
  floor: number;
  building?: 'main' | 'hotel';
  confinedRoomId?: string;
  hp: number;
  maxHp: number;
  facing: -1 | 1;
  state: ZombieAIState;
  targetX: number | null;
  targetFloor: number | null;
  patrolMinX: number;
  patrolMaxX: number;
  waitTimer: number;
  lostTimer: number;
  attackTimer: number;
  hitFlash: number;
  aiAccum: number;
}

export interface NoiseEvent {
  x: number;
  y: number;
  floor: number;
  radius: number;
  strength: number;
  age: number;
}

export interface NoiseRing {
  x: number;
  y: number;
  floor: number;
  maxRadius: number;
  age: number;
  duration: number;
  color: string;
}

export interface ThrownDecoy {
  x: number;
  y: number;
  floor: number;
  ttl: number;
  pingTimer: number;
}

export interface BulletTracer {
  x1: number;
  x2: number;
  floor: number;
  age: number;
  duration: number;
  isShotgun?: boolean;
}

export interface FloatingText {
  x: number;
  yOffset: number;
  floor: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

export interface Particle {
  x: number;
  yOffset: number;
  vx: number;
  vy: number;
  floor: number;
  color: string;
  size: number;
  age: number;
  duration: number;
}

export interface PlayerStats {
  water: number;
  food: number;
  health: number;
  stamina: number;
  morale: number;
}

export interface NpcState {
  id: string;
  name: string;
  role: string;
  floor: number;
  x: number;
  facing?: -1 | 1;
  wanderTimer?: number;
  wanderDir?: -1 | 0 | 1;
  building?: 'main' | 'hotel';
  location?: 'world' | 'home' | 'hotel_base';
  recruited: boolean;
  alive: boolean;
  hunger: number;
  foodCansToday: number;
  foodCansNeeded: number;
  waterBottlesToday: number;
  waterBottlesNeeded: number;
  hp: number;
  caredToday: boolean;
  shirtColor: string;
}

export interface ZombieCorpse {
  uid: number;
  floor: number;
  x: number;
}

export interface SupplyCrate {
  id: string;
  floor: number;
  x: number;
  loot: ItemStack[];
}

export interface SubtitleItem {
  text: string;
  ttl: number;
}

export interface GameState {
  version: number;
  seed: number;
  difficulty: Difficulty;
  day: number;
  maxDays: number;
  clock: number; // minutes from 0..1440 (360 = 06:00)
  phase: GamePhase;
  player: {
    x: number;
    floor: number;
    facing: -1 | 1;
    stats: PlayerStats;
    infected: boolean;
    starveDays: number;
    dehydrateDays: number;
    flashlightOn: boolean;
    headlampOn?: boolean;
    batteryCharge: number; // 0..100
    selectedSlot: number;
    attackCooldown: number;
    hurtFlash: number;
    sneaking: boolean;
    running: boolean;
    infiniteAmmo: boolean;
    freeCraft: boolean;
    hasBackpack: boolean;
    carriedCorpses: number;
    maxCorpses: number;
    inventory: (ItemStack | null)[];
    inventorySize: number;
  };
  home: {
    storage: (ItemStack | null)[];
    doorLevel: 0 | 1 | 2 | 3;
    doorHp: number;
    bellTrapActive: boolean;
    rainCollector: null | { container: 'bottle_empty' | 'bucket'; waterUnits: number };
    restBedsBuilt: number;
  };
  hotel: {
    lockers: (ItemStack | null)[][]; // 8 lockers x 120 slots
  };
  policeChest?: (ItemStack | null)[];
  hanhQuest?: {
    itemId: string;
    count: number;
    completedCount: number;
  };
  roof: {
    furnaceBurnSeconds: number;
    boilQueue: number;
    boilTimer: number;
    readyCleanWater: number;
    rainBasins: number;
    basinWaterUnits: number;
  };
  noise: {
    level: number;
    dayTotal: number;
    peak: number;
    alarmCooldown: number;
  };
  rooms: Record<string, RoomData>;
  openDoors: Record<string, boolean>; // key: roomId
  zombies: ZombieState[];
  corpses: ZombieCorpse[];
  supplyCrates: SupplyCrate[];
  npcs: NpcState[];
  floor1SpawnTimer: number;
  nextZombieUid: number;
  activeEvent: EventDef | null;
  flags: {
    helpedNeighbor: number;
    selfishChoices: number;
    keptHope: number;
    trustedSignal7: boolean;
    doubtedSignal7: boolean;
    radioCheckedToday: boolean;
    roofSignaledDay30: boolean;
    roofUnlocked: boolean;
    neighborAlive: boolean;
    signal7Appeared: boolean;
    journalDoneToday: boolean;
    nightSurvivedCount: number;
  };
  notesFound: string[];
  statsLog: {
    itemsLooted: number;
    zombiesKilled: number;
    damageTaken: number;
    daysWaterZero: number;
    daysFoodZero: number;
  };
  nightState: {
    attackers: number;
    doorDps: number;
    elapsed: number;
    duration: number;
    breached: boolean;
    summaryText: string;
  };
  ending: EndingType | null;
  endingReason: string;
}

export interface KeyBindings {
  left: string;
  right: string;
  up: string;
  down: string;
  sneak: string;
  run: string;
  interact: string;
  flashlight: string;
  use: string;
  inventory: string;
  map: string;
}

export interface SettingsState {
  sfxVolume: number;
  musicVolume: number;
  subtitles: boolean;
  colorblindMode: boolean;
  reduceMotion: boolean;
  bindings: KeyBindings;
}

export interface GameData {
  items: Record<string, ItemDef>;
  recipes: RecipeDef[];
  lootTables: LootTables;
  enemies: Record<ZombieType, EnemyDef>;
  events: EventDef[];
  notes: NoteDef[];
}
