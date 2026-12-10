import {
  HOTEL_OFFSET_TILES,
  HOTEL_ROOF_FLOOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PALETTE,
  TILE_SIZE,
  TIME_SUNSET_MIN,
  TIME_WARNING_MIN
} from '../config';
import { AudioEngine } from '../core/audio';
import { drawItemIcon } from '../core/sprites';
import { countItem } from '../systems/inventory';
import { GameData, GameState, SettingsState } from '../types';

export function formatClock(minutes: number): string {
  const m = Math.floor(minutes) % 1440;
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function drawBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pct: number,
  color: string,
  label: string,
  colorblindMode: boolean,
  symbol = ''
): void {
  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PALETTE.wallLight;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  const clamped = Math.max(0, Math.min(1, pct));
  const fillW = Math.round((w - 2) * clamped);
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, y + 1, fillW, h - 2);

  if (colorblindMode && clamped < 0.3) {
    ctx.fillStyle = PALETTE.textMain;
    ctx.fillRect(x + 1, y + 1, 2, h - 2);
  }

  ctx.fillStyle = PALETTE.textMain;
  ctx.font = 'bold 7px monospace';
  const txt = colorblindMode && symbol ? `${symbol} ${label}` : label;
  ctx.fillText(txt, x + 2, y - 2);
}

export function renderHud(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  data: GameData,
  settings: SettingsState,
  audio: AudioEngine,
  promptText: string | null,
  toastText: string | null
): void {
  // Top bar
  ctx.fillStyle = 'rgba(15, 14, 23, 0.9)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, 22);
  ctx.fillStyle = PALETTE.wallLight;
  ctx.fillRect(0, 22, LOGICAL_WIDTH, 1);

  ctx.font = 'bold 9px monospace';
  ctx.fillStyle = PALETTE.textMain;
  const inHotel = state.player.x >= HOTEL_OFFSET_TILES * TILE_SIZE;
  const floorLabel = inHotel
    ? state.player.floor === HOTEL_ROOF_FLOOR
      ? 'KS.MÁI'
      : `KS.T.${state.player.floor}`
    : state.player.floor === 31
      ? 'MÁI'
      : `T.${state.player.floor}`;
  ctx.fillText(`Ngày ${state.day}/${state.maxDays}  ${formatClock(state.clock)}  [${floorLabel}]`, 6, 14);

  // Day/Evening/Night indicator
  const isNight = state.phase === 'night' || state.clock >= TIME_SUNSET_MIN;
  const isWarning = state.clock >= TIME_WARNING_MIN && state.clock < TIME_SUNSET_MIN;
  ctx.fillStyle = isNight ? PALETTE.danger : isWarning ? PALETTE.warning : PALETTE.warmLight;
  ctx.fillRect(194, 6, 8, 8);
  ctx.font = '8px monospace';
  ctx.fillText(
    state.phase === 'night' ? 'ĐÊM' : isWarning ? 'VỀ NHÀ!' : isNight ? 'TỐI' : 'NGÀY',
    206,
    13
  );

  // Flashlight battery badge
  ctx.fillStyle = state.player.flashlightOn ? PALETTE.warmLight : PALETTE.textSub;
  ctx.fillText(`Pin:${Math.round(state.player.batteryCharge)}%`, 255, 13);

  // Noise meter
  const noisePct = state.noise.level / 100;
  const noiseColor =
    state.noise.level >= 86
      ? PALETTE.danger
      : state.noise.level >= 61
        ? PALETTE.warning
        : state.noise.level >= 31
          ? PALETTE.warmLight
          : PALETTE.cleanWater;

  ctx.fillStyle = PALETTE.textSub;
  ctx.fillText(`Ồn ${Math.round(state.noise.level)}`, 322, 13);
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(362, 6, 110, 9);
  ctx.strokeStyle = PALETTE.wallLight;
  ctx.strokeRect(362.5, 6.5, 109, 8);
  ctx.fillStyle = noiseColor;
  ctx.fillRect(363, 7, Math.round(108 * noisePct), 7);
  // Alarm threshold marker at 86%
  ctx.fillStyle = PALETTE.danger;
  ctx.fillRect(363 + Math.round(108 * 0.86), 5, 1, 11);

  // Bottom bar
  ctx.fillStyle = 'rgba(15, 14, 23, 0.94)';
  ctx.fillRect(0, LOGICAL_HEIGHT - 38, LOGICAL_WIDTH, 38);
  ctx.fillStyle = PALETTE.wallLight;
  ctx.fillRect(0, LOGICAL_HEIGHT - 39, LOGICAL_WIDTH, 1);

  const s = state.player.stats;
  drawBar(ctx, 6, LOGICAL_HEIGHT - 27, 46, 6, s.water / 100, PALETTE.water, `Nước:${Math.round(s.water)}`, settings.colorblindMode, 'W');
  drawBar(ctx, 56, LOGICAL_HEIGHT - 27, 46, 6, s.food / 100, PALETTE.woodLight, `Ăn:${Math.round(s.food)}`, settings.colorblindMode, 'F');
  drawBar(ctx, 106, LOGICAL_HEIGHT - 27, 46, 6, s.health / 100, PALETTE.danger, `HP:${Math.round(s.health)}`, settings.colorblindMode, '+');
  drawBar(ctx, 156, LOGICAL_HEIGHT - 27, 46, 6, s.stamina / 100, PALETTE.cleanWater, `Lực:${Math.round(s.stamina)}`, settings.colorblindMode, 'S');
  drawBar(ctx, 206, LOGICAL_HEIGHT - 27, 46, 6, s.morale / 100, '#9d8df1', `Tâm:${Math.round(s.morale)}`, settings.colorblindMode, 'M');

  // Status badges (infected, sneaking, corpses & NPCs on Floor 30)
  ctx.font = '8px monospace';
  const recruitedAlive = state.npcs.filter((n) => n.recruited && n.alive).length;
  if (state.player.infected) {
    ctx.fillStyle = PALETTE.danger;
    ctx.fillText('NHIỄM BỆNH!', 6, LOGICAL_HEIGHT - 8);
  } else if (state.player.sneaking) {
    ctx.fillStyle = PALETTE.cleanWater;
    ctx.fillText(`RÓN RÉN | Xác:${state.player.carriedCorpses}/4`, 6, LOGICAL_HEIGHT - 8);
  } else {
    ctx.fillStyle = PALETTE.textSub;
    ctx.fillText(
      `Xác:${state.player.carriedCorpses}/4  NPC T.30:${recruitedAlive}/10 (Giường:${state.home.restBedsBuilt})`,
      6,
      LOGICAL_HEIGHT - 8
    );
  }

  // Rooftop furnace / boiler indicator in top bar if active
  if (state.roof.furnaceBurnSeconds > 0 || state.roof.readyCleanWater > 0) {
    ctx.fillStyle = PALETTE.cleanWater;
    ctx.font = '7px monospace';
    ctx.fillText(
      `Mái: Lò ${Math.ceil(state.roof.furnaceBurnSeconds)}s | Sạch:${state.roof.readyCleanWater}`,
      140,
      20
    );
  }

  // Hotbar 8 slots on bottom right
  const slotStartX = 278;
  const slotY = LOGICAL_HEIGHT - 32;
  for (let i = 0; i < 8; i++) {
    const sx = slotStartX + i * 24;
    const isSel = state.player.selectedSlot === i;
    ctx.fillStyle = isSel ? PALETTE.wall : PALETTE.bgDark;
    ctx.fillRect(sx, slotY, 22, 22);
    ctx.strokeStyle = isSel ? PALETTE.warmLight : PALETTE.wallLight;
    ctx.strokeRect(sx + 0.5, slotY + 0.5, 21, 21);

    const stack = state.player.inventory[i];
    if (stack) {
      drawItemIcon(ctx, stack.id, sx + 3, slotY + 3);
      if (stack.count > 1) {
        ctx.fillStyle = PALETTE.bgDarkest;
        ctx.fillRect(sx + 13, slotY + 13, 8, 8);
        ctx.fillStyle = PALETTE.textMain;
        ctx.font = '7px monospace';
        ctx.fillText(`${stack.count}`, sx + 14, slotY + 20);
      }
    }
    ctx.fillStyle = PALETTE.detailLight;
    ctx.font = '7px monospace';
    ctx.fillText(`${i + 1}`, sx + 2, slotY + 7);
  }

  // Selected item name below hotbar
  const selStack = state.player.inventory[state.player.selectedSlot];
  if (selStack && data.items[selStack.id]) {
    const selDef = data.items[selStack.id];
    ctx.fillStyle = selDef.gun ? PALETTE.warmLight : PALETTE.textSub;
    ctx.font = '8px monospace';
    const gunInfo = selDef.gun
      ? ` [Đạn: ${state.player.infiniteAmmo ? '∞' : countItem(state.player.inventory, selDef.gun.ammoItem)}]`
      : '';
    ctx.fillText(`${selDef.name}${gunInfo}`, slotStartX, LOGICAL_HEIGHT - 2);
  }

  // Context prompt (supports multi-line \n when both chest [F] and door [E] are in range)
  if (promptText) {
    ctx.font = '8px monospace';
    const lines = promptText.split('\n');
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const pw = Math.min(440, maxLineW + 14);
    const ph = lines.length * 11 + 4;
    const px = Math.round((LOGICAL_WIDTH - pw) / 2);
    const py = LOGICAL_HEIGHT - 42 - ph;
    ctx.fillStyle = 'rgba(15, 14, 23, 0.92)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = PALETTE.warmLight;
    ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    ctx.fillStyle = PALETTE.warmLight;
    lines.forEach((line, idx) => {
      ctx.fillText(line, px + 7, py + 10 + idx * 11);
    });
  }

  // Active objective tracker (top-left below bar)
  const recruitedCount = state.npcs.filter(
    (n) => n.recruited && n.alive && n.location !== 'hotel_base'
  ).length;
  const criticalNpcs = state.npcs.filter(
    (n) => n.recruited && n.alive && n.hunger < 15 && n.waterBottlesToday < 5
  );
  let objective = '';
  if (criticalNpcs.length > 0) {
    objective = `KHẨN CẤP: ${criticalNpcs.map((n) => n.name).join(', ')} đói <15 & khát <5 — cho ăn uống trước tối!`;
  } else if (state.day === 1 && !state.flags.radioCheckedToday) {
    objective = 'Mục tiêu: Đọc Sổ tay & Bật Radio ở đầu giường [E]';
  } else if (state.day >= 30) {
    objective = 'NGÀY 30: Mang Radio lên Sân thượng phát tín hiệu BÌNH MINH 30!';
  } else if (recruitedCount < 10) {
    objective = `Mục tiêu: Cứu NPC T.10-28 (${recruitedCount}/10) · Đun nước trên Mái`;
  } else {
    objective = `Mục tiêu: Chăm sóc 10 NPC T.30 & sống tới Ngày 30`;
  }
  ctx.font = '7px monospace';
  const objW = ctx.measureText(objective).width + 10;
  ctx.fillStyle = 'rgba(15, 14, 23, 0.78)';
  ctx.fillRect(6, 25, objW, 12);
  ctx.strokeStyle = PALETTE.wallLight;
  ctx.strokeRect(6.5, 25.5, objW - 1, 11);
  ctx.fillStyle = state.day === 20 ? PALETTE.warning : PALETTE.cleanWater;
  ctx.fillText(objective, 11, 33);

  // Toast feedback
  if (toastText) {
    ctx.font = '8px monospace';
    const tw = Math.min(440, ctx.measureText(toastText).width + 14);
    const tx = Math.round((LOGICAL_WIDTH - tw) / 2);
    ctx.fillStyle = 'rgba(27, 26, 42, 0.92)';
    ctx.fillRect(tx, 39, tw, 14);
    ctx.strokeStyle = PALETTE.cleanWater;
    ctx.strokeRect(tx + 0.5, 39.5, tw - 1, 13);
    ctx.fillStyle = PALETTE.textMain;
    ctx.fillText(toastText, tx + 7, 49);
  }

  // Accessibility Subtitles
  if (settings.subtitles && audio.subtitles.length > 0) {
    let sy = 56;
    ctx.font = '8px monospace';
    for (const sub of audio.subtitles) {
      const sw = ctx.measureText(sub.text).width + 10;
      ctx.fillStyle = 'rgba(15, 14, 23, 0.8)';
      ctx.fillRect(8, sy, sw, 12);
      ctx.fillStyle = PALETTE.warning;
      ctx.fillText(sub.text, 13, sy + 9);
      sy += 14;
    }
  }
}
