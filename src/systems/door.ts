import { DIFFICULTY_MODS, DOOR_MAX_HP } from '../config';
import { GameState } from '../types';
import { countItem, removeItem } from './inventory';

export function repairHomeDoor(state: GameState): { ok: boolean; message: string; noise: number } {
  const maxHp = DOOR_MAX_HP[state.home.doorLevel];
  if (state.home.doorHp >= maxHp) {
    return { ok: false, message: 'Cửa vẫn còn nguyên vẹn.', noise: 0 };
  }
  if (countItem(state.player.inventory, 'plank') < 1 || countItem(state.player.inventory, 'nails') < 2) {
    return { ok: false, message: 'Cần 1 Ván gỗ + 2 Đinh để sửa cửa.', noise: 0 };
  }
  removeItem(state.player.inventory, 'plank', 1);
  removeItem(state.player.inventory, 'nails', 2);

  const hasHammer = countItem(state.player.inventory, 'hammer') > 0;
  const heal = hasHammer ? 85 : 55;
  const noise = hasHammer ? 8 : 16;
  state.home.doorHp = Math.min(maxHp, state.home.doorHp + heal);

  return {
    ok: true,
    message: `Đã sửa cửa (+${heal} HP, độ bền ${Math.round(state.home.doorHp)}/${maxHp}).`,
    noise
  };
}

export function computeNightAttack(state: GameState): { attackers: number; doorDps: number } {
  const diffMult = DIFFICULTY_MODS[state.difficulty].zombieMult;
  const base = Math.max(1, Math.floor((state.day + 1) / 3));
  const fromNoise = Math.floor(state.noise.dayTotal / 140);
  const migrationExtra = state.activeEvent?.effects.some((e) => e.type === 'extra_zombies') ? 1 : 0;

  let attackers = Math.max(1, Math.round((base + fromNoise + migrationExtra) * diffMult));
  if (state.home.bellTrapActive) {
    attackers = Math.max(1, attackers - 1);
  }
  const doorDps = attackers * 1.9;
  return { attackers, doorDps };
}
