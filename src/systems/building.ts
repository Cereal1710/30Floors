import {
  DIFFICULTY_MODS,
  DOOR_MAX_HP,
  FLOOR_TILES_WIDTH,
  MAX_DAYS,
  MAX_FLOOR,
  MIN_FLOOR,
  STAIRS_TILE_X,
  TILE_SIZE,
  TIME_START_MIN,
  ZOMBIE_MAX_FLOOR
} from '../config';
import { SeededRNG } from '../core/rng';
import {
  Difficulty,
  GameData,
  GameState,
  ItemStack,
  NpcState,
  RoomData,
  RoomKind,
  ZombieType
} from '../types';
import { addItem } from './inventory';

interface RoomTemplate {
  id: string;
  floor: number;
  name: string;
  kind: RoomKind;
  xStart: number;
  xEnd: number;
  doorTileX: number;
  locked?: boolean;
  unlockWith?: 'bolt_cutter';
}

const VAULT_FLOORS = new Set([3, 6, 10, 14, 18, 22, 25, 27]);
const ROOM_CYCLE: RoomKind[] = ['kitchen', 'bedroom', 'bathroom', 'utility'];
const KIND_LABEL: Record<RoomKind, string> = {
  home: 'Nhà',
  kitchen: 'Bếp',
  bedroom: 'Ngủ',
  bathroom: 'Tắm',
  utility: 'Kỹ thuật',
  locked_vault: 'Kho khóa',
  roof_hatch: 'Mái',
  npc_room: 'Cư dân'
};

function buildTemplates(): RoomTemplate[] {
  const list: RoomTemplate[] = [];

  for (let floor = MIN_FLOOR; floor <= MAX_FLOOR; floor++) {
    if (floor === 30) {
      list.push(
        { id: 'f30_home', floor: 30, name: 'Căn hộ 3001 (Nhà)', kind: 'home', xStart: 1, xEnd: 11, doorTileX: 11 },
        { id: 'f30_3002', floor: 30, name: 'Khu nghỉ 3002', kind: 'npc_room', xStart: 25, xEnd: 34, doorTileX: 25 },
        { id: 'f30_3003', floor: 30, name: 'Khu nghỉ 3003', kind: 'npc_room', xStart: 34, xEnd: 42, doorTileX: 34 }
      );
      continue;
    }

    if (floor === 1) {
      // Floor 1: wide open lobby corridor with 2 small side rooms
      list.push(
        { id: 'f1_101', floor: 1, name: 'Quầy bảo vệ 101', kind: 'utility', xStart: 1, xEnd: 7, doorTileX: 7 },
        {
          id: 'f1_102',
          floor: 1,
          name: 'Kho sảnh 102',
          kind: 'locked_vault',
          xStart: 36,
          xEnd: 42,
          doorTileX: 36,
          locked: true,
          unlockWith: 'bolt_cutter'
        }
      );
      continue;
    }

    const k1 = floor === 29 ? 'npc_room' : ROOM_CYCLE[(floor * 3 + 0) % 4];
    const k2 = ROOM_CYCLE[(floor * 3 + 1) % 4];
    const k3 = VAULT_FLOORS.has(floor) ? 'locked_vault' : ROOM_CYCLE[(floor * 3 + 2) % 4];
    const k4 = ROOM_CYCLE[(floor * 3 + 3) % 4];

    list.push(
      {
        id: `f${floor}_${floor}01`,
        floor,
        name: `Căn ${floor}01 (${KIND_LABEL[k1]})`,
        kind: k1,
        xStart: 1,
        xEnd: 10,
        doorTileX: 10
      },
      {
        id: `f${floor}_${floor}02`,
        floor,
        name: `Căn ${floor}02 (${KIND_LABEL[k2]})`,
        kind: k2,
        xStart: 11,
        xEnd: 18,
        doorTileX: 18
      },
      {
        id: `f${floor}_${floor}03`,
        floor,
        name: `Căn ${floor}03 (${KIND_LABEL[k3]})`,
        kind: k3,
        xStart: 25,
        xEnd: 33,
        doorTileX: 25,
        locked: k3 === 'locked_vault',
        unlockWith: k3 === 'locked_vault' ? 'bolt_cutter' : undefined
      },
      {
        id: `f${floor}_${floor}04`,
        floor,
        name: `Căn ${floor}04 (${KIND_LABEL[k4]})`,
        kind: k4,
        xStart: 34,
        xEnd: 42,
        doorTileX: 34
      }
    );
  }

  return list;
}

function buildInitialNpcs(rng: SeededRNG, rooms: Record<string, RoomData>): NpcState[] {
  const base = [
    { id: 'npc_hanh', name: 'Bà Hạnh', job: 'Hàng xóm', hunger: 75, water: 1, hp: 90, shirtColor: '#8d6e4a' },
    { id: 'npc_bao', name: 'Bác Bảo', job: 'Bảo vệ', hunger: 70, water: 0, hp: 95, shirtColor: '#3a86ff' },
    { id: 'npc_lan', name: 'Cô Lan', job: 'Y tá', hunger: 68, water: 0, hp: 85, shirtColor: '#74c69d' },
    { id: 'npc_tuan', name: 'Anh Tuấn', job: 'Thợ điện', hunger: 65, water: 0, hp: 90, shirtColor: '#ff9f1c' },
    { id: 'npc_minh', name: 'Em Minh', job: 'Sinh viên', hunger: 60, water: 0, hp: 80, shirtColor: '#9d8df1' },
    { id: 'npc_hung', name: 'Chú Hùng', job: 'Thợ mộc', hunger: 65, water: 0, hp: 90, shirtColor: '#c9a66b' },
    { id: 'npc_mai', name: 'Chị Mai', job: 'Dược sĩ', hunger: 60, water: 0, hp: 85, shirtColor: '#e63946' },
    { id: 'npc_nam', name: 'Anh Nam', job: 'Tài xế', hunger: 55, water: 0, hp: 75, shirtColor: '#2d6a4f' },
    { id: 'npc_huong', name: 'Chị Hương', job: 'Giáo viên', hunger: 55, water: 0, hp: 75, shirtColor: '#ffd166' },
    { id: 'npc_tu', name: 'Ông Tư', job: 'Thủ kho', hunger: 50, water: 0, hp: 70, shirtColor: '#7b789c' }
  ];
  const allRooms = Object.values(rooms);
  return base.map((n) => {
    const floor = rng.int(10, 28);
    const floorRooms = allRooms.filter((r) => r.floor === floor && !r.locked);
    const candidates = floorRooms.length > 0 ? floorRooms : allRooms.filter((r) => r.floor === floor);
    const chosenRoom = candidates.length > 0 ? rng.pick(candidates) : null;
    const x = chosenRoom
      ? Math.round(((chosenRoom.xStart + chosenRoom.xEnd) / 2) * TILE_SIZE)
      : rng.int(0, 1) === 0
        ? rng.int(72, 240)
        : rng.int(420, 560);
    return {
      id: n.id,
      name: n.name,
      role: `${n.job} (Tầng ${floor})`,
      floor,
      x,
      recruited: false,
      alive: true,
      hunger: n.hunger,
      foodCansToday: 0,
      foodCansNeeded: 2,
      waterBottlesToday: n.water,
      waterBottlesNeeded: 5,
      hp: n.hp,
      caredToday: false,
      shirtColor: n.shirtColor
    };
  });
}

function generateRoomLoot(
  kind: RoomKind,
  rng: SeededRNG,
  data: GameData,
  difficulty: Difficulty
): ItemStack[] {
  if (kind === 'home' || kind === 'npc_room' || kind === 'roof_hatch') return [];
  const table = data.lootTables[kind] ?? data.lootTables.kitchen;
  const mult = DIFFICULTY_MODS[difficulty].lootMult;
  const baseRolls = kind === 'locked_vault' ? rng.int(5, 7) : rng.int(3, 5);
  const rolls = Math.max(2, Math.round(baseRolls * mult));

  const items: ItemStack[] = [];
  for (let i = 0; i < rolls; i++) {
    const entry = rng.weightedPick(table);
    if (!entry) continue;
    const count = Math.max(1, Math.round(rng.int(entry.min, entry.max) * Math.max(1, mult)));
    const existing = items.find((s) => s.id === entry.item && data.items[s.id]?.stackable);
    if (existing) {
      existing.count = Math.min(data.items[existing.id].maxStack, existing.count + count);
    } else {
      items.push({ id: entry.item, count, ageDays: 0 });
    }
  }
  return items;
}

export function createNewGameState(
  data: GameData,
  seed = Date.now() & 0x7fffffff,
  difficulty: Difficulty = 'normal'
): GameState {
  const rng = new SeededRNG(seed);
  const templates = buildTemplates();
  const rooms: Record<string, RoomData> = {};
  const openDoors: Record<string, boolean> = {};

  for (const tpl of templates) {
    const loot = generateRoomLoot(tpl.kind, rng, data, difficulty);
    rooms[tpl.id] = {
      id: tpl.id,
      floor: tpl.floor,
      name: tpl.name,
      kind: tpl.kind,
      xStart: tpl.xStart,
      xEnd: tpl.xEnd,
      doorTileX: tpl.doorTileX,
      locked: tpl.locked ?? false,
      unlockWith: tpl.unlockWith,
      looted: tpl.kind === 'home' || tpl.kind === 'npc_room',
      loot
    };
    openDoors[tpl.id] = tpl.floor === 30 && tpl.kind === 'npc_room';
  }

  // Guarantee bolt_cutter in early reachable utility rooms (floors 28/26/24)
  const cutterRoomId = rng.pick(['f28_2804', 'f26_2604', 'f24_2404']);
  if (rooms[cutterRoomId] && !rooms[cutterRoomId].loot.some((s) => s.id === 'bolt_cutter')) {
    rooms[cutterRoomId].loot.push({ id: 'bolt_cutter', count: 1, ageDays: 0 });
  }

  // Guarantee a radio on floor 28, 27, or 25
  const radioRoomId = rng.pick(['f28_2801', 'f27_2701', 'f25_2502']);
  if (rooms[radioRoomId] && !rooms[radioRoomId].loot.some((s) => s.id === 'radio')) {
    rooms[radioRoomId].loot.push({ id: 'radio', count: 1, ageDays: 0 });
  }

  // Guarantee pistol + shotgun in locked vaults
  const pistolVaultId = 'f27_2703';
  if (rooms[pistolVaultId]) {
    if (!rooms[pistolVaultId].loot.some((s) => s.id === 'pistol')) {
      rooms[pistolVaultId].loot.push({ id: 'pistol', count: 1, ageDays: 0 });
    }
    rooms[pistolVaultId].loot.push({ id: 'ammo_pistol', count: 8, ageDays: 0 });
  }
  const shotgunVaultId = 'f25_2503';
  if (rooms[shotgunVaultId]) {
    rooms[shotgunVaultId].loot.push({ id: 'shotgun', count: 1, ageDays: 0 });
    rooms[shotgunVaultId].loot.push({ id: 'ammo_shotgun', count: 4, ageDays: 0 });
  }
  const floor1GuardRoomId = 'f1_101';
  if (rooms[floor1GuardRoomId]) {
    if (!rooms[floor1GuardRoomId].loot.some((s) => s.id === 'shotgun')) {
      rooms[floor1GuardRoomId].loot.push({ id: 'shotgun', count: 1, ageDays: 0 });
    }
    rooms[floor1GuardRoomId].loot.push({ id: 'ammo_shotgun', count: 6, ageDays: 0 });
  }

  // Distribute all 12 story notes across rooms
  const lootableRooms = Object.values(rooms).filter(
    (r) => r.kind !== 'home' && r.kind !== 'npc_room'
  );
  const shuffledNotes = [...data.notes];
  for (let i = shuffledNotes.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [shuffledNotes[i], shuffledNotes[j]] = [shuffledNotes[j], shuffledNotes[i]];
  }
  for (let i = 0; i < Math.min(shuffledNotes.length, lootableRooms.length); i++) {
    lootableRooms[i].noteId = shuffledNotes[i].id;
  }

  // Former soldier starter loadout: pistol + 17 bullets (leaves 2 free slots for looting!)
  const inventory: (ItemStack | null)[] = Array(8).fill(null);
  addItem(inventory, data.items, 'pistol', 1);
  addItem(inventory, data.items, 'ammo_pistol', 17);
  addItem(inventory, data.items, 'knife', 1);
  addItem(inventory, data.items, 'flashlight', 1);
  addItem(inventory, data.items, 'water_clean', 1);
  addItem(inventory, data.items, 'bottle_empty', 2);

  const storage: (ItemStack | null)[] = Array(200).fill(null);
  addItem(storage, data.items, 'canned_food', 3);
  addItem(storage, data.items, 'bandage', 2);
  addItem(storage, data.items, 'water_dirty', 2);
  addItem(storage, data.items, 'plank', 6);
  addItem(storage, data.items, 'nails', 12);
  addItem(storage, data.items, 'cloth', 4);
  addItem(storage, data.items, 'charcoal', 3);
  addItem(storage, data.items, 'fuel', 2);
  addItem(storage, data.items, 'lighter', 1);

  return {
    version: 1,
    seed,
    difficulty,
    day: 1,
    maxDays: MAX_DAYS,
    clock: TIME_START_MIN,
    phase: 'morning',
    player: {
      x: 72,
      floor: 30,
      facing: 1,
      stats: { water: 92, food: 92, health: 100, stamina: 100, morale: 85 },
      infected: false,
      starveDays: 0,
      dehydrateDays: 0,
      flashlightOn: false,
      batteryCharge: 85,
      selectedSlot: 0,
      attackCooldown: 0,
      hurtFlash: 0,
      sneaking: false,
      running: false,
      infiniteAmmo: false,
      freeCraft: false,
      hasBackpack: false,
      carriedCorpses: 0,
      maxCorpses: 4,
      inventory,
      inventorySize: 8
    },
    home: {
      storage,
      doorLevel: 0,
      doorHp: DOOR_MAX_HP[0],
      bellTrapActive: false,
      rainCollector: null,
      restBedsBuilt: 2
    },
    roof: {
      furnaceBurnSeconds: 0,
      boilQueue: 0,
      boilTimer: 0,
      readyCleanWater: 0,
      rainBasins: 0,
      basinWaterUnits: 2
    },
    noise: {
      level: 0,
      dayTotal: 0,
      peak: 0,
      alarmCooldown: 0
    },
    rooms,
    openDoors,
    zombies: [],
    corpses: [],
    supplyCrates: [],
    npcs: buildInitialNpcs(rng, rooms),
    floor1SpawnTimer: 0,
    nextZombieUid: 1,
    activeEvent: null,
    flags: {
      helpedNeighbor: 0,
      selfishChoices: 0,
      keptHope: 0,
      trustedSignal7: false,
      doubtedSignal7: false,
      radioCheckedToday: false,
      roofSignaledDay30: false,
      roofUnlocked: true, // Roof is NOT locked!
      neighborAlive: true,
      signal7Appeared: false,
      journalDoneToday: false,
      nightSurvivedCount: 0
    },
    notesFound: [],
    statsLog: {
      itemsLooted: 0,
      zombiesKilled: 0,
      damageTaken: 0,
      daysWaterZero: 0,
      daysFoodZero: 0
    },
    nightState: {
      attackers: 1,
      doorDps: 2,
      elapsed: 0,
      duration: 18,
      breached: false,
      summaryText: ''
    },
    ending: null,
    endingReason: ''
  };
}

export function spawnSingleZombie(
  state: GameState,
  data: GameData,
  floor: number,
  tileX: number,
  type: ZombieType
): void {
  const clampedFloor = Math.max(MIN_FLOOR, Math.min(ZOMBIE_MAX_FLOOR, floor));
  const def = data.enemies[type];
  const x = Math.max(24, Math.min((FLOOR_TILES_WIDTH - 2) * TILE_SIZE, tileX * TILE_SIZE + 8));
  state.zombies.push({
    uid: state.nextZombieUid++,
    type,
    x,
    y: 0,
    floor: clampedFloor,
    hp: def.hp,
    maxHp: def.hp,
    facing: x > 350 ? -1 : 1,
    state: 'idle',
    targetX: null,
    targetFloor: null,
    patrolMinX: Math.max(24, x - 72),
    patrolMaxX: Math.min((FLOOR_TILES_WIDTH - 2) * TILE_SIZE, x + 72),
    waitTimer: 0,
    lostTimer: 0,
    attackTimer: 0,
    hitFlash: 0,
    aiAccum: (state.nextZombieUid % 5) * 0.08
  });
}

export function spawnDayZombies(state: GameState, data: GameData): void {
  const rng = new SeededRNG((state.seed + state.day * 7919) | 0);
  const mult = DIFFICULTY_MODS[state.difficulty].zombieMult;

  state.zombies = [];
  state.corpses = [];

  const npcSafeRoomIds = new Set<string>();
  for (const npc of state.npcs) {
    if (!npc.alive || npc.recruited) continue;
    const room = getRoomAt(state, npc.floor, npc.x);
    if (room) npcSafeRoomIds.add(room.id);
  }

  for (let floor = MIN_FLOOR; floor <= ZOMBIE_MAX_FLOOR; floor++) {
    // Progressive density: upper floors sparse, bottom 5 floors heavy, floor 1 packed!
    let count = 1;
    if (floor === 1) {
      count = Math.round(14 * mult);
    } else if (floor <= 5) {
      count = Math.round(rng.int(5, 7) * mult);
    } else if (floor <= 10) {
      count = Math.round(rng.int(3, 4) * mult);
    } else if (floor <= 19) {
      count = Math.round(rng.int(1, 3) * mult);
    } else {
      count = rng.next() < 0.72 * mult ? 1 : 0;
    }

    if (
      floor <= 10 &&
      (state.activeEvent?.effects.some((e) => e.type === 'extra_zombies') ?? false)
    ) {
      count += 1;
    }

    for (let i = 0; i < count; i++) {
      let tileX =
        floor === 1 ? rng.int(8, 35) : rng.int(4, FLOOR_TILES_WIDTH - 4);
      if (Math.abs(tileX - STAIRS_TILE_X) <= 1) tileX += 3;
      const targetRoom = getRoomAt(state, floor, tileX * TILE_SIZE + 8);
      if (targetRoom && npcSafeRoomIds.has(targetRoom.id)) {
        // Keep zombies in the open central corridor outside rooms where unrecruited NPCs are sheltering
        tileX = rng.pick([19, 20, 24]);
      }

      let type: ZombieType = 'shambler';
      const roll = rng.next();
      if ((floor <= 5 || state.day >= 7) && roll > 0.74) type = 'blind';
      else if ((floor <= 8 || state.day >= 3) && roll > 0.5) type = 'runner';

      spawnSingleZombie(state, data, floor, tileX, type);
    }
  }
}

export function spawnDailySupplies(state: GameState, data: GameData): void {
  const rng = new SeededRNG((state.seed + state.day * 3571) | 0);
  const crateFloors = [28, 26, 24, 21, 17, 13, 8, 4];
  state.supplyCrates = [];

  for (let i = 0; i < crateFloors.length; i++) {
    const floor = crateFloors[i];
    const x = rng.next() < 0.5 ? rng.int(18, 20) * TILE_SIZE + 8 : rng.int(23, 24) * TILE_SIZE + 8;
    const loot: ItemStack[] = [
      { id: 'plank', count: rng.int(2, 3), ageDays: 0 },
      { id: 'nails', count: rng.int(4, 8), ageDays: 0 },
      {
        id: rng.pick(['canned_food', 'water_clean', 'cloth', 'charcoal', 'fuel', 'ammo_pistol']),
        count: rng.int(2, 4),
        ageDays: 0
      }
    ];
    state.supplyCrates.push({ id: `crate_${state.day}_${i}`, floor, x, loot });
  }

  // Restock ~30% of previously looted unlocked rooms each morning
  if (state.day > 1) {
    for (const room of Object.values(state.rooms)) {
      if (
        room.looted &&
        !room.locked &&
        room.kind !== 'home' &&
        room.kind !== 'npc_room' &&
        rng.next() < 0.3
      ) {
        room.loot = generateRoomLoot(room.kind, rng, data, state.difficulty);
        room.looted = false;
      }
    }
  }
}

export function getRoomAt(state: GameState, floor: number, xPx: number): RoomData | null {
  const tileX = Math.floor(xPx / TILE_SIZE);
  for (const room of Object.values(state.rooms)) {
    if (room.floor === floor && tileX >= room.xStart && tileX < room.xEnd) {
      return room;
    }
  }
  return null;
}

export function getNearestDoor(state: GameState, floor: number, xPx: number): RoomData | null {
  let best: RoomData | null = null;
  let bestDist = 24;
  for (const room of Object.values(state.rooms)) {
    if (room.floor !== floor || room.id === 'f30_3003') continue;
    const doorX = room.doorTileX * TILE_SIZE + 8;
    const dist = Math.abs(doorX - xPx);
    if (dist <= bestDist) {
      bestDist = dist;
      best = room;
    }
  }
  return best;
}

export function isNpcCritical(npc: NpcState): boolean {
  return npc.recruited && npc.alive && npc.hunger < 15 && npc.waterBottlesToday < 5;
}

export function applyNpcNightSurvival(state: GameState): number {
  const recruited = state.npcs.filter((n) => n.recruited && n.alive);
  let diedTonight = 0;
  recruited.forEach((npc, idx) => {
    if (npc.hunger < 15 && npc.waterBottlesToday < 5) {
      npc.hp = 0;
      npc.alive = false;
      diedTonight += 1;
      return;
    }
    const missingWater = Math.max(0, npc.waterBottlesNeeded - npc.waterBottlesToday);
    const missingFood = Math.max(0, npc.foodCansNeeded - npc.foodCansToday);
    npc.hunger = Math.max(0, Math.min(100, npc.hunger - missingFood * 35));
    const lacksBed = idx >= state.home.restBedsBuilt;
    let hpDelta = 0;
    if (missingWater > 0) hpDelta -= missingWater * 8;
    if (missingFood > 0) hpDelta -= missingFood * 20;
    if (lacksBed) hpDelta -= 6;
    if (missingWater === 0 && missingFood === 0 && !lacksBed) hpDelta += 8;

    npc.hp = Math.max(0, Math.min(100, npc.hp + hpDelta));
    if (npc.hp <= 0) {
      npc.alive = false;
      diedTonight += 1;
    }
  });
  return diedTonight;
}

export function isDoorBlockingAt(
  state: GameState,
  floor: number,
  fromX: number,
  toX: number
): RoomData | null {
  for (const room of Object.values(state.rooms)) {
    if (room.floor !== floor || room.id === 'f30_3003') continue;
    if (state.openDoors[room.id]) continue;
    const doorX = room.doorTileX * TILE_SIZE + 8;
    if ((fromX < doorX && toX >= doorX) || (fromX > doorX && toX <= doorX)) {
      return room;
    }
  }
  return null;
}
