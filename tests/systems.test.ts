import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../src/core/audio';
import { loginOrRegisterUsername } from '../src/core/accountStore';
import {
  applyNpcNightSurvival,
  createNewGameState,
  getRoomAt,
  isNpcCritical,
  spawnDayZombies,
  spawnSingleZombie
} from '../src/systems/building';
import { updateZombies } from '../src/systems/zombies';
import { canCraftRecipe, executeCraft } from '../src/systems/crafting';
import { computeNightAttack, repairHomeDoor } from '../src/systems/door';
import {
  addItem,
  agePerishables,
  countItem,
  dedupeSingleStackItems,
  findSingleStackDuplicates,
  removeItem,
  sortSlots,
  swapOrStackSlot
} from '../src/systems/inventory';
import { NoiseSystem } from '../src/systems/noise';
import { findTilePath } from '../src/systems/pathfinding';
import { evaluateGameEnding } from '../src/systems/story';
import { GameData } from '../src/types';

function loadTestGameData(): GameData {
  const dir = join(process.cwd(), 'public', 'data');
  return {
    items: JSON.parse(readFileSync(join(dir, 'items.json'), 'utf8')),
    recipes: JSON.parse(readFileSync(join(dir, 'recipes.json'), 'utf8')),
    lootTables: JSON.parse(readFileSync(join(dir, 'loot_tables.json'), 'utf8')),
    enemies: JSON.parse(readFileSync(join(dir, 'enemies.json'), 'utf8')),
    events: JSON.parse(readFileSync(join(dir, 'events.json'), 'utf8')),
    notes: JSON.parse(readFileSync(join(dir, 'notes.json'), 'utf8'))
  };
}

describe('Tầng 30 MVP core systems', () => {
  const data = loadTestGameData();

  it('creates a 30-floor building, 10 NPCs, soldier 17 bullets, and floor-28 zombie cap', () => {
    const state = createNewGameState(data, 12345, 'normal');
    const floors = new Set(Object.values(state.rooms).map((r) => r.floor));
    expect(floors.size).toBe(30);
    expect(floors.has(1)).toBe(true);
    expect(floors.has(30)).toBe(true);
    expect(state.flags.roofUnlocked).toBe(true);
    expect(state.maxDays).toBe(30);
    expect(data.items.key_roof).toBeUndefined();
    expect(state.npcs.length).toBe(25);
    const mainNpcs = state.npcs.filter((n) => (n.building ?? 'main') === 'main');
    const hotelHallNpcs = state.npcs.filter(
      (n) => n.building === 'hotel' && n.location === 'world'
    );
    const hotelBaseNpcs = state.npcs.filter((n) => n.location === 'hotel_base');
    expect(mainNpcs.length).toBe(10);
    expect(hotelHallNpcs.length).toBe(10);
    expect(hotelBaseNpcs.length).toBe(5);
    expect(
      mainNpcs.every((n) => (n.id === 'npc_hanh' ? n.floor === 29 : n.floor >= 10 && n.floor <= 28))
    ).toBe(true);
    expect(state.hanhQuest).toBeDefined();
    expect(hotelHallNpcs.every((n) => n.floor >= 2 && n.floor <= 20)).toBe(true);
    expect(hotelBaseNpcs.every((n) => n.floor === 21)).toBe(true);
    // Every main-building NPC spawns inside a closed room so zombies cannot attack them at spawn
    for (const npc of mainNpcs) {
      const room = getRoomAt(state, npc.floor, npc.x);
      expect(room).not.toBeNull();
      expect(state.openDoors[room!.id]).toBe(false);
    }
    expect(state.home.storage.length).toBe(200);
    expect(state.hotel.lockers.length).toBe(8);
    expect(state.hotel.lockers.every((l) => l.length === 120)).toBe(true);

    expect(countItem(state.player.inventory, 'pistol')).toBe(1);
    expect(countItem(state.player.inventory, 'ammo_pistol')).toBe(17);
    expect(state.rooms.f1_101.loot.some((s) => s.id === 'shotgun')).toBe(true);
    expect(state.rooms.f1_101.loot.some((s) => s.id === 'headlamp')).toBe(true);

    const allLootIds = Object.values(state.rooms).flatMap((r) => r.loot.map((s) => s.id));
    expect(allLootIds).toContain('bolt_cutter');
    expect(allLootIds).toContain('radio');
    expect(allLootIds).toContain('pistol');
    expect(allLootIds).toContain('shotgun');

    spawnDayZombies(state, data);
    expect(state.zombies.every((z) => z.floor >= 1 && z.floor <= 28)).toBe(true);
    // No zombie spawns inside a room occupied by an unrecruited NPC
    const npcRoomIds = new Set(
      state.npcs.map((n) => getRoomAt(state, n.floor, n.x)?.id).filter(Boolean)
    );
    for (const z of state.zombies) {
      const zr = getRoomAt(state, z.floor, z.x);
      if (zr) expect(npcRoomIds.has(zr.id)).toBe(false);
    }
    const floor1Count = state.zombies.filter((z) => z.floor === 1).length;
    const floor26Count = state.zombies.filter((z) => z.floor === 26).length;
    expect(floor1Count).toBeGreaterThan(floor26Count);
  });

  it('emits noise, decays over time, and lets zombies hear within radius', () => {
    const state = createNewGameState(data, 42, 'normal');
    spawnDayZombies(state, data);
    const noise = new NoiseSystem();

    const z = state.zombies[0];
    z.floor = 29;
    z.x = 200;

    noise.emit(state, 240, 29, 20, 10);
    expect(state.noise.level).toBeGreaterThan(0);
    expect(noise.rings.length).toBe(1);

    const heard = noise.heardBy(z, 140);
    expect(heard).not.toBeNull();

    noise.update(2.0, state, false);
    expect(state.noise.level).toBe(0);
  });

  it('finds multi-floor paths through the central stairwell and blocks floors 29-30', () => {
    const path = findTilePath(6, 20, 34, 30);
    expect(path.length).toBeGreaterThan(0);
    const last = path[path.length - 1];
    expect(last.floor).toBe(28);
    expect(last.tileX).toBe(34);
  });

  it('handles inventory stacking, spoilage, crafting, and door repairs', () => {
    const state = createNewGameState(data, 777, 'normal');
    state.player.floor = 30;
    state.player.x = 88; // near stove

    addItem(state.player.inventory, data.items, 'water_dirty', 1);
    addItem(state.player.inventory, data.items, 'purify_tab', 1);

    const tabletRecipe = data.recipes.find((r) => r.id === 'purify_tablet')!;
    expect(canCraftRecipe(tabletRecipe, state).ok).toBe(true);
    const crafted = executeCraft(tabletRecipe, state, data);
    expect(crafted.ok).toBe(true);
    expect(countItem(state.player.inventory, 'water_clean')).toBeGreaterThanOrEqual(2);

    // Spoilage
    addItem(state.player.inventory, data.items, 'bread', 1);
    agePerishables(state.player.inventory, data.items, 3);
    expect(countItem(state.player.inventory, 'bread')).toBe(0);

    // Craft rain basin & rest bed
    state.player.inventory = Array(8).fill(null);
    addItem(state.player.inventory, data.items, 'plank', 2);
    addItem(state.player.inventory, data.items, 'nails', 6);
    addItem(state.player.inventory, data.items, 'cloth', 2);
    const basinRecipe = data.recipes.find((r) => r.id === 'craft_rain_basin')!;
    expect(executeCraft(basinRecipe, state, data).ok).toBe(true);
    expect(countItem(state.player.inventory, 'rain_basin')).toBe(1);

    const bedRecipe = data.recipes.find((r) => r.id === 'build_rest_bed')!;
    expect(executeCraft(bedRecipe, state, data).ok).toBe(true);
    expect(state.home.restBedsBuilt).toBe(4);

    // Craft gun & ammo
    state.player.inventory = Array(8).fill(null);
    addItem(state.player.inventory, data.items, 'iron_bar', 1);
    addItem(state.player.inventory, data.items, 'nails', 8);
    addItem(state.player.inventory, data.items, 'hammer', 1);
    addItem(state.player.inventory, data.items, 'charcoal', 1);
    addItem(state.player.inventory, data.items, 'fuel', 1);

    const pistolRecipe = data.recipes.find((r) => r.id === 'craft_pistol')!;
    expect(executeCraft(pistolRecipe, state, data).ok).toBe(true);
    expect(countItem(state.player.inventory, 'pistol')).toBe(1);

    const ammoRecipe = data.recipes.find((r) => r.id === 'craft_ammo_pistol')!;
    expect(executeCraft(ammoRecipe, state, data).ok).toBe(true);
    expect(countItem(state.player.inventory, 'ammo_pistol')).toBe(6);

    // Free craft cheat: craft anything without materials
    state.player.inventory = Array(8).fill(null);
    state.player.freeCraft = true;
    const shotgunRecipe = data.recipes.find((r) => r.id === 'craft_shotgun')!;
    expect(canCraftRecipe(shotgunRecipe, state).ok).toBe(true);
    expect(executeCraft(shotgunRecipe, state, data).ok).toBe(true);
    expect(countItem(state.player.inventory, 'shotgun')).toBe(1);
  });

  it('auto-sorts stacks, preserves duplicate pistols, dedupes other single-stack items, and supports drag-swap', () => {
    const state = createNewGameState(data, 55, 'normal');
    state.home.storage = Array(200).fill(null);
    state.home.storage[0] = { id: 'nails', count: 5 };
    state.home.storage[2] = { id: 'pistol', count: 1 };
    state.home.storage[4] = { id: 'bat', count: 1 };
    state.home.storage[9] = { id: 'nails', count: 7 };
    state.home.storage[10] = { id: 'pistol', count: 1 };
    state.home.storage[12] = { id: 'bat', count: 1 };

    // Pistols are NEVER flagged or deleted when sorting/deduping
    const dupes = findSingleStackDuplicates(state.home.storage, data.items);
    expect(dupes.length).toBe(1);
    expect(dupes[0].itemId).toBe('bat');
    expect(dupes[0].count).toBe(2);

    const removed = dedupeSingleStackItems(state.home.storage, data.items);
    expect(removed).toBe(1);
    sortSlots(state.home.storage, data.items);
    expect(countItem(state.home.storage, 'pistol')).toBe(2);
    expect(countItem(state.home.storage, 'bat')).toBe(1);
    expect(countItem(state.home.storage, 'nails')).toBe(12);

    // Drag swap/stack test
    state.player.inventory = Array(8).fill(null);
    state.player.inventory[0] = { id: 'nails', count: 4 };
    state.player.inventory[3] = { id: 'nails', count: 3 };
    swapOrStackSlot(state.player.inventory, 0, state.player.inventory, 3, data.items);
    expect(state.player.inventory[0]).toBeNull();
    expect(state.player.inventory[3]?.count).toBe(7);
  });

  it('evaluates endings A, B, C, and D correctly', () => {
    const state = createNewGameState(data, 99, 'normal');
    expect(evaluateGameEnding(state)).toBeNull();

    // Ending D (hidden)
    state.flags.roofSignaledDay30 = true;
    state.flags.helpedNeighbor = 3;
    state.player.stats.morale = 80;
    state.notesFound = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'];
    expect(evaluateGameEnding(state)?.ending).toBe('D');

    // Ending A
    state.flags.helpedNeighbor = 0;
    expect(evaluateGameEnding(state)?.ending).toBe('A');

    // Ending B
    state.flags.roofSignaledDay30 = false;
    state.flags.trustedSignal7 = true;
    expect(evaluateGameEnding(state)?.ending).toBe('B');

    // Ending C
    state.flags.trustedSignal7 = false;
    state.player.stats.health = 0;
    expect(evaluateGameEnding(state)?.ending).toBe('C');
  });

  it('validates username (>6 chars, no spaces, unique) and password (>=8 chars)', () => {
    expect(loginOrRegisterUsername('abc defg', '12345678', true).ok).toBe(false);
    expect(loginOrRegisterUsername('abcdef', '12345678', true).ok).toBe(false);
    expect(loginOrRegisterUsername('abcdefg', '1234567', true).ok).toBe(false);

    const regOk = loginOrRegisterUsername('Survivor01', '12345678', true);
    expect(regOk.ok).toBe(true);
    expect(regOk.user?.label).toBe('Survivor01');

    // Duplicate username (case-insensitive) rejected
    expect(loginOrRegisterUsername('survivor01', '87654321', true).ok).toBe(false);

    // Wrong password rejected, correct password accepted
    expect(loginOrRegisterUsername('Survivor01', '00000000', false).ok).toBe(false);
    expect(loginOrRegisterUsername('survivor01', '12345678', false).ok).toBe(true);
  });

  it('keeps NPCs safe behind closed doors at spawn, then lets zombies attack once door opens', () => {
    const state = createNewGameState(data, 777, 'normal');
    const npc = state.npcs.find((n) => (n.building ?? 'main') === 'main' && n.floor <= 28)!;
    const npcRoom = getRoomAt(state, npc.floor, npc.x)!;
    expect(npcRoom).toBeTruthy();
    expect(state.openDoors[npcRoom.id]).toBe(false);

    const initialHp = npc.hp;
    state.player.floor = npc.floor;
    state.player.x = npc.x < 300 ? 640 : 24;
    state.zombies = [];
    spawnSingleZombie(state, data, npc.floor, npcRoom.doorTileX, 'runner');
    const z = state.zombies[0];
    z.x = npcRoom.doorTileX * 16 + (npc.x > npcRoom.doorTileX * 16 ? -12 : 12);

    const noise = new NoiseSystem();
    const audio = new AudioEngine();
    for (let i = 0; i < 40; i++) {
      updateZombies(state, data, noise, audio, 0.1);
    }
    expect(npc.hp).toBe(initialHp);

    // Open the door -> zombie can now see, approach, and attack the NPC
    state.openDoors[npcRoom.id] = true;
    for (let i = 0; i < 80; i++) {
      updateZombies(state, data, noise, audio, 0.1);
    }
    expect(npc.hp).toBeLessThan(initialHp);
  });

  it('flags NPCs with hunger < 15 and water < 5 and kills them at night if uncared for', () => {
    const state = createNewGameState(data, 555, 'normal');
    const npcA = state.npcs[0];
    const npcB = state.npcs[1];
    npcA.recruited = true;
    npcB.recruited = true;

    npcA.hunger = 14;
    npcA.waterBottlesToday = 4;
    expect(isNpcCritical(npcA)).toBe(true);

    npcB.hunger = 14;
    npcB.waterBottlesToday = 5;
    npcB.foodCansToday = 2;
    expect(isNpcCritical(npcB)).toBe(false);

    const died = applyNpcNightSurvival(state);
    expect(died).toBe(1);
    expect(npcA.alive).toBe(false);
    expect(npcA.hp).toBe(0);
    expect(npcB.alive).toBe(true);
  });

  it('keeps Floor 12 skybridge clear, confines hotel zombies to rooms, and self-sustains hotel_base NPCs', () => {
    const state = createNewGameState(data, 777, 'normal');
    // Floor 12 skybridge blocking rooms removed
    expect(state.rooms.f12_1203).toBeUndefined();
    expect(state.rooms.f12_1204).toBeUndefined();
    expect(state.rooms.h_f12_1).toBeUndefined();
    expect(state.rooms.h_f12_2).toBeUndefined();

    // Hotel zombies only inside hotel rooms (never in hallway)
    spawnDayZombies(state, data);
    const hotelZombies = state.zombies.filter((z) => z.building === 'hotel');
    expect(hotelZombies.length).toBeGreaterThan(0);
    expect(hotelZombies.every((z) => Boolean(z.confinedRoomId))).toBe(true);

    // Hotel base 5 survivors self-sustain even with 0 food/water from player
    const baseNpcs = state.npcs.filter((n) => n.location === 'hotel_base');
    expect(baseNpcs.length).toBe(5);
    for (const n of baseNpcs) {
      n.hunger = 0;
      n.waterBottlesToday = 0;
      n.foodCansToday = 0;
      expect(isNpcCritical(n)).toBe(false);
    }
    const died = applyNpcNightSurvival(state);
    expect(died).toBe(0);
    expect(baseNpcs.every((n) => n.alive)).toBe(true);
  });

  it('provides open F1 exit to street, police car chest with 5 pistols, 2 shotguns, 4 rifles (10 dmg / 0.2s cd)', () => {
    const state = createNewGameState(data, 888, 'normal');
    expect(state.openDoors.f1_101).toBe(true);
    expect(data.items.rifle?.gun?.damage).toBe(10);
    expect(data.items.rifle?.gun?.cooldown).toBe(0.2);
    expect(data.items.ammo_rifle?.maxStack).toBe(30);

    const chest = state.policeChest ?? [];
    expect(countItem(chest, 'pistol')).toBe(5);
    expect(countItem(chest, 'ammo_pistol')).toBe(30);
    expect(countItem(chest, 'shotgun')).toBe(2);
    expect(countItem(chest, 'ammo_shotgun')).toBe(15);
    expect(countItem(chest, 'rifle')).toBe(4);
    expect(countItem(chest, 'ammo_rifle')).toBe(960);
  });
});
