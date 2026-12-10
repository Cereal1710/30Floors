import { DOOR_MAX_HP, HOTEL_OFFSET_TILES, HOTEL_ROOF_FLOOR, TILE_SIZE } from '../config';
import { GameData, GameState, RecipeDef } from '../types';
import { addItem, countItem, removeItem } from './inventory';

export function isNearHomeStove(state: GameState): boolean {
  const atHomeStove = state.player.floor === 30 && state.player.x >= 20 && state.player.x <= 150;
  const hotelStartPx = HOTEL_OFFSET_TILES * TILE_SIZE;
  const atBaseStove =
    state.player.floor === HOTEL_ROOF_FLOOR &&
    state.player.x >= hotelStartPx + 220 &&
    state.player.x <= hotelStartPx + 360;
  return atHomeStove || atBaseStove;
}

export function isNearHomeDoor(state: GameState): boolean {
  return state.player.floor === 30 && state.player.x >= 120 && state.player.x <= 210;
}

export function canCraftRecipe(
  recipe: RecipeDef,
  state: GameState
): { ok: boolean; reason?: string } {
  if (recipe.result.restBedUpgrade !== undefined && state.home.restBedsBuilt >= 10) {
    return { ok: false, reason: 'Đã đủ tối đa 10 chỗ nghỉ trên Tầng 30' };
  }
  if (recipe.result.doorUpgrade !== undefined) {
    const target = recipe.result.doorUpgrade;
    if (state.home.doorLevel >= target) {
      return { ok: false, reason: `Cửa đã ở cấp ${state.home.doorLevel}` };
    }
    if (!state.player.freeCraft && state.home.doorLevel !== target - 1) {
      return { ok: false, reason: `Cần gia cố cấp ${target - 1} trước` };
    }
  }

  if (state.player.freeCraft) {
    return { ok: true };
  }

  if (recipe.station === 'stove' && !isNearHomeStove(state)) {
    return { ok: false, reason: 'Cần đứng gần bếp trong căn hộ tầng 30' };
  }
  if (recipe.station === 'door' && !isNearHomeDoor(state)) {
    return { ok: false, reason: 'Cần đứng gần cửa căn hộ tầng 30' };
  }
  if (recipe.station === 'floor30' && state.player.floor !== 30) {
    return { ok: false, reason: 'Cần đứng ở Tầng 30 để xây chỗ nghỉ' };
  }

  for (const inp of recipe.inputs) {
    if (countItem(state.player.inventory, inp.item) < inp.count) {
      return { ok: false, reason: 'Thiếu nguyên liệu' };
    }
  }
  return { ok: true };
}

export function executeCraft(
  recipe: RecipeDef,
  state: GameState,
  data: GameData
): { ok: boolean; message: string } {
  const check = canCraftRecipe(recipe, state);
  if (!check.ok) {
    return { ok: false, message: check.reason ?? 'Không thể chế tạo' };
  }

  if (recipe.result.item && recipe.result.count && !state.player.freeCraft) {
    // Verify inventory space
    const hasEmpty = state.player.inventory.some((s) => s === null);
    const freedByConsume = recipe.inputs.some(
      (i) => i.consume !== false && countItem(state.player.inventory, i.item) === i.count
    );
    const resultDef = data.items[recipe.result.item];
    const canStack =
      resultDef?.stackable &&
      state.player.inventory.some(
        (s) => s && s.id === recipe.result.item && s.count < resultDef.maxStack
      );
    if (!hasEmpty && !freedByConsume && !canStack) {
      return { ok: false, message: 'Túi đồ đã đầy!' };
    }
  }

  if (!state.player.freeCraft) {
    for (const inp of recipe.inputs) {
      if (inp.consume !== false) {
        removeItem(state.player.inventory, inp.item, inp.count);
      }
    }
  }

  if (recipe.result.item && recipe.result.count) {
    const leftover = addItem(
      state.player.inventory,
      data.items,
      recipe.result.item,
      recipe.result.count
    );
    if (leftover > 0) {
      addItem(state.home.storage, data.items, recipe.result.item, leftover);
    }
  }
  if (recipe.result.doorUpgrade !== undefined) {
    state.home.doorLevel = recipe.result.doorUpgrade;
    state.home.doorHp = DOOR_MAX_HP[state.home.doorLevel];
  }
  if (recipe.result.restBedUpgrade !== undefined) {
    state.home.restBedsBuilt = Math.min(10, state.home.restBedsBuilt + recipe.result.restBedUpgrade);
  }

  if (!state.player.freeCraft) {
    state.clock = Math.min(1380, state.clock + recipe.time);
  }
  return { ok: true, message: `Đã hoàn thành: ${recipe.name}` };
}
