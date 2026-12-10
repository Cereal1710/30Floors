import { GameData, GameState, ItemStack } from '../types';
import { countItem, removeItem } from './inventory';

export function clampStat(v: number, max = 100): number {
  return Math.max(0, Math.min(max, Math.round(v * 10) / 10));
}

export function getMaxStamina(state: GameState): number {
  return state.player.stats.food < 25 ? 70 : 100;
}

export function updateStatsContinuous(
  state: GameState,
  dt: number,
  running: boolean,
  moving: boolean
): void {
  const stats = state.player.stats;
  const maxStam = getMaxStamina(state);

  if (running && moving) {
    stats.stamina = Math.max(0, stats.stamina - 15 * dt);
    // Running burns extra water
    stats.water = Math.max(0, stats.water - 0.03 * dt);
  } else {
    const regenRate = stats.water < 25 ? 4 : 8;
    const mult = moving ? 0.45 : 1.0;
    stats.stamina = Math.min(maxStam, stats.stamina + regenRate * mult * dt);
  }

  if ((state.player.flashlightOn || state.player.headlampOn) && state.player.batteryCharge > 0) {
    state.player.batteryCharge = Math.max(0, state.player.batteryCharge - 0.85 * dt);
    if (state.player.batteryCharge <= 0) {
      state.player.flashlightOn = false;
      state.player.headlampOn = false;
    }
  }

  // Natural minor drain during day exploration (~8 water, ~6 food over ~220s day)
  if (state.phase === 'day' || state.phase === 'evening') {
    stats.water = Math.max(0, stats.water - 0.032 * dt);
    stats.food = Math.max(0, stats.food - 0.024 * dt);

    if (stats.water <= 0 || stats.food <= 0) {
      stats.health = Math.max(0, stats.health - 0.18 * dt);
    }
    if (state.player.infected) {
      stats.health = Math.max(0, stats.health - 0.25 * dt);
    }
  }
}

export function useInventorySlot(
  state: GameState,
  data: GameData,
  slotIdx: number
): { used: boolean; message: string; noise?: number } {
  const stack = state.player.inventory[slotIdx];
  if (!stack) {
    return { used: false, message: 'Ô túi đồ trống.' };
  }
  const def = data.items[stack.id];
  if (!def || !def.use) {
    return { used: false, message: `${def?.name ?? 'Vật phẩm'} không thể dùng trực tiếp.` };
  }

  const u = def.use;
  const stats = state.player.stats;

  if (u.installTrap) {
    if (state.player.floor !== 30 || state.player.x > 210) {
      return { used: false, message: 'Chỉ đặt bẫy chuông ở cửa căn hộ tầng 30.' };
    }
    if (state.home.bellTrapActive) {
      return { used: false, message: 'Bẫy chuông đã được lắp sẵn.' };
    }
    state.home.bellTrapActive = true;
    consumeSlot(state.player.inventory, slotIdx);
    return { used: true, message: 'Đã lắp bẫy chuông trước cửa nhà!', noise: 4 };
  }

  if (u.rechargeBattery) {
    if (countItem(state.player.inventory, 'flashlight') === 0 && countItem(state.player.inventory, 'radio') === 0) {
      return { used: false, message: 'Cần có Đèn pin hoặc Radio để dùng pin.' };
    }
    state.player.batteryCharge = Math.min(100, state.player.batteryCharge + u.rechargeBattery);
    consumeSlot(state.player.inventory, slotIdx);
    return { used: true, message: `Đã nạp pin (+${u.rechargeBattery}%).` };
  }

  if (u.food) stats.food = clampStat(stats.food + u.food, Math.max(100, stats.food));
  if (u.water) stats.water = clampStat(stats.water + u.water, Math.max(100, stats.water));
  if (u.health) stats.health = clampStat(stats.health + u.health, Math.max(100, stats.health));
  if (u.stamina) stats.stamina = Math.min(getMaxStamina(state), stats.stamina + u.stamina);
  if (u.morale) stats.morale = clampStat(stats.morale + u.morale);

  let extra = '';
  if (u.cureInfection && state.player.infected) {
    state.player.infected = false;
    extra = ' Đã khỏi nhiễm trùng!';
  }
  if (u.infectChance && Math.random() < u.infectChance) {
    state.player.infected = true;
    extra = ' Bụng quặn đau — bạn đã bị nhiễm bệnh!';
  }

  if (def.stackable || def.category === 'food' || def.category === 'water' || def.category === 'medical') {
    consumeSlot(state.player.inventory, slotIdx);
  } else if (def.id === 'book') {
    consumeSlot(state.player.inventory, slotIdx);
  }

  return {
    used: true,
    message: `Đã dùng ${def.name}.${extra}`,
    noise: u.noise
  };
}

function consumeSlot(slots: (ItemStack | null)[], idx: number): void {
  const s = slots[idx];
  if (!s) return;
  s.count -= 1;
  if (s.count <= 0) slots[idx] = null;
}

// Keep unused helper clean for direct tests
export { removeItem };
