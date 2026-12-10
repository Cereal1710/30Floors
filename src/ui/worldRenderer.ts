import {
  FLOOR_HEIGHT_PX,
  FLOOR_TILES_WIDTH,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_FLOOR,
  MIN_FLOOR,
  PALETTE,
  ROOF_FLOOR,
  STAIRS_TILE_X,
  TILE_SIZE,
  TIME_SUNSET_MIN
} from '../config';
import {
  drawCorpseSprite,
  drawHelicopterSprite,
  drawNpcSprite,
  drawPlayerSprite,
  drawZombieSprite
} from '../core/sprites';
import { NoiseSystem } from '../systems/noise';
import { BulletTracer, FloatingText, GameState, Particle, ThrownDecoy } from '../types';

export function floorToBaseY(floor: number): number {
  return (ROOF_FLOOR - floor) * FLOOR_HEIGHT_PX + 48;
}

function lerpRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * c);
  const g = Math.round(a[1] + (b[1] - a[1]) * c);
  const bl = Math.round(a[2] + (b[2] - a[2]) * c);
  return `rgb(${r}, ${g}, ${bl})`;
}

function getSkyColors(clock: number): { top: string; bottom: string; nightFactor: number } {
  const stops: Array<{
    t: number;
    top: [number, number, number];
    bottom: [number, number, number];
  }> = [
    { t: 360, top: [72, 146, 214], bottom: [134, 198, 242] }, // 06:00 sáng xanh tươi
    { t: 720, top: [52, 128, 208], bottom: [104, 182, 238] }, // 12:00 trưa
    { t: 970, top: [64, 102, 166], bottom: [118, 148, 196] }, // 16:10 chiều
    { t: 1050, top: [74, 54, 108], bottom: [164, 92, 114] }, // 17:30 hoàng hôn
    { t: 1110, top: [26, 24, 52], bottom: [52, 42, 78] }, // 18:30 chạng vạng
    { t: 1150, top: [11, 10, 22], bottom: [18, 17, 34] } // 19:10 tối đen
  ];

  const c = Math.max(stops[0].t, Math.min(stops[stops.length - 1].t, clock));
  for (let i = 0; i < stops.length - 1; i++) {
    const s0 = stops[i];
    const s1 = stops[i + 1];
    if (c >= s0.t && c <= s1.t) {
      const f = (c - s0.t) / Math.max(1, s1.t - s0.t);
      const nightFactor = Math.max(0, Math.min(1, (c - 1000) / 140));
      return {
        top: lerpRgb(s0.top, s1.top, f),
        bottom: lerpRgb(s0.bottom, s1.bottom, f),
        nightFactor
      };
    }
  }
  return { top: 'rgb(11, 10, 22)', bottom: 'rgb(18, 17, 34)', nightFactor: 1 };
}

export function renderWorld(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  noise: NoiseSystem,
  decoys: ThrownDecoy[],
  tracers: BulletTracer[],
  particles: Particle[],
  floatingTexts: FloatingText[],
  _hasPrompt: boolean,
  animTime: number,
  moving: boolean,
  camX: number,
  camY: number,
  screenShake: number,
  helicopter: { x: number; yOffset: number; rotorPhase: number; variant?: 'rescue' | 'black' } | null = null,
  hidePlayer = false
): void {
  const shakeX = screenShake > 0 ? Math.round((Math.random() - 0.5) * screenShake * 4) : 0;
  const shakeY = screenShake > 0 ? Math.round((Math.random() - 0.5) * screenShake * 4) : 0;

  const sky = getSkyColors(state.clock);
  const skyGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
  skyGrad.addColorStop(0, sky.top);
  skyGrad.addColorStop(1, sky.bottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  // Subtle stars at dusk/night or soft clouds during the day
  if (sky.nightFactor > 0.35) {
    ctx.fillStyle = `rgba(242, 240, 255, ${(sky.nightFactor - 0.35) * 0.9})`;
    for (let i = 0; i < 24; i++) {
      const sx = (i * 73 + 19) % LOGICAL_WIDTH;
      const sy = (i * 41 + 11) % Math.floor(LOGICAL_HEIGHT * 0.65);
      ctx.fillRect(sx, sy, 1, 1);
    }
  } else {
    ctx.fillStyle = `rgba(242, 240, 255, ${(1 - sky.nightFactor * 2.5) * 0.35})`;
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 130 + animTime * 4) % (LOGICAL_WIDTH + 60)) - 40;
      const cy = 26 + (i % 3) * 28;
      ctx.fillRect(Math.round(cx), cy, 28, 6);
      ctx.fillRect(Math.round(cx) + 6, cy - 3, 14, 3);
    }
  }

  ctx.save();
  ctx.translate(Math.round(-camX + shakeX), Math.round(-camY + shakeY));

  const worldWidthPx = FLOOR_TILES_WIDTH * TILE_SIZE;

  for (let floor = MIN_FLOOR; floor <= ROOF_FLOOR; floor++) {
    const baseY = floorToBaseY(floor);
    if (baseY < camY - 24 || baseY - FLOOR_HEIGHT_PX > camY + LOGICAL_HEIGHT + 24) {
      continue;
    }

    if (floor === ROOF_FLOOR) {
      // Roof slab sits directly against the unified sky and meets Floor 30 flush
      ctx.fillStyle = PALETTE.wall;
      ctx.fillRect(8, baseY, worldWidthPx - 16, 16);
      ctx.fillStyle = PALETTE.wallLight;
      ctx.fillRect(8, baseY, worldWidthPx - 16, 3);

      // Railing
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(16, baseY - 14, worldWidthPx - 32, 2);
      for (let rx = 24; rx < worldWidthPx - 24; rx += 24) {
        ctx.fillRect(rx, baseY - 14, 2, 14);
      }

      // 1. Rain Basins & Water Tank (x=120)
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(108, baseY - 26, 24, 26);
      ctx.fillStyle = PALETTE.water;
      ctx.fillRect(112, baseY - 20, 16, 12);
      for (let b = 0; b < state.roof.rainBasins; b++) {
        const bx = 76 + b * 14;
        ctx.fillStyle = PALETTE.wood;
        ctx.fillRect(bx, baseY - 7, 11, 7);
        ctx.fillStyle = state.roof.basinWaterUnits > 0 ? PALETTE.water : PALETTE.wallLight;
        ctx.fillRect(bx + 1, baseY - 6, 9, 2);
      }
      ctx.font = '7px monospace';
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillText(`CHẬU MƯA (${state.roof.rainBasins}) [${state.roof.basinWaterUnits} nc]`, 74, baseY - 30);

      // 2. Zombie Corpse Furnace (x=270)
      const burning = state.roof.furnaceBurnSeconds > 0;
      ctx.fillStyle = PALETTE.wall;
      ctx.fillRect(256, baseY - 24, 28, 24);
      ctx.fillStyle = burning ? PALETTE.danger : PALETTE.bgDarkest;
      ctx.fillRect(262, baseY - 14, 16, 11);
      if (burning && Math.floor(animTime * 8) % 2 === 0) {
        ctx.fillStyle = PALETTE.warmLight;
        ctx.fillRect(265, baseY - 11, 10, 6);
      }
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(267, baseY - 36, 6, 12); // chimney
      ctx.fillStyle = burning ? PALETTE.warning : PALETTE.textSub;
      const burnSec = Math.ceil(state.roof.furnaceBurnSeconds);
      ctx.fillText(burning ? `LÒ NUNG (${burnSec}s)` : 'LÒ NUNG (TẮT)', 244, baseY - 40);

      // 3. Water Boiler Pot (x=340)
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(328, baseY - 18, 24, 18);
      ctx.fillStyle = state.roof.boilQueue > 0 ? PALETTE.warning : PALETTE.water;
      ctx.fillRect(332, baseY - 15, 16, 7);
      ctx.fillStyle = PALETTE.cleanWater;
      ctx.fillText(
        `ĐUN NƯỚC (${state.roof.boilQueue} chờ | ${state.roof.readyCleanWater} sạch)`,
        312,
        baseY - 24
      );

      // 4. Roof Radio Beacon Tower (x=500)
      ctx.fillStyle = PALETTE.textSub;
      ctx.fillRect(498, baseY - 40, 4, 40);
      ctx.fillStyle = state.flags.roofSignaledDay30 ? PALETTE.cleanWater : PALETTE.danger;
      if (Math.floor(animTime * 2) % 2 === 0 || state.flags.roofSignaledDay30) {
        ctx.fillRect(497, baseY - 43, 6, 4);
      }
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillText('TRẠM TÍN HIỆU', 474, baseY - 46);
    } else {
      // Interior floor background
      ctx.fillStyle = floor === 1 ? '#1a1520' : PALETTE.bgDark;
      ctx.fillRect(16, baseY - 48, worldWidthPx - 32, 48);

      ctx.fillStyle = floor === 1 ? '#291e2b' : '#222036';
      ctx.fillRect(16, baseY - 48, worldWidthPx - 32, 16);

      // Subtle hallway windows showing current outside sky color
      for (let wx = 304; wx <= 388; wx += 74) {
        ctx.fillStyle = sky.bottom;
        ctx.fillRect(wx, baseY - 34, 16, 14);
        ctx.strokeStyle = PALETTE.wallLight;
        ctx.strokeRect(wx + 0.5, baseY - 33.5, 15, 13);
      }

      ctx.fillStyle = PALETTE.wall;
      ctx.fillRect(16, baseY, worldWidthPx - 32, 16);
      ctx.fillStyle = PALETTE.wallLight;
      ctx.fillRect(16, baseY, worldWidthPx - 32, 2);

      // Outer walls (full 64px floor height so no sky leaks between floors)
      ctx.fillStyle = PALETTE.wallLight;
      ctx.fillRect(8, baseY - 48, 8, 64);
      ctx.fillRect(worldWidthPx - 16, baseY - 48, 8, 64);

      // Stairwell
      const sx = STAIRS_TILE_X * TILE_SIZE;
      ctx.fillStyle = '#141320';
      ctx.fillRect(sx, baseY - 48, TILE_SIZE * 2, 48);
      ctx.fillStyle = PALETTE.detailLight;
      for (let step = 0; step < 6; step++) {
        ctx.fillRect(sx + 2 + step * 4, baseY - 6 - step * 7, 10, 2);
      }
      ctx.font = '7px monospace';
      ctx.fillStyle = floor >= 29 ? PALETTE.cleanWater : floor <= 5 ? PALETTE.danger : PALETTE.textSub;
      ctx.fillText(`T.${floor}`, sx + 6, baseY - 38);

      if (floor === 30) {
        ctx.fillStyle = PALETTE.cleanWater;
        ctx.fillRect(sx + 4, baseY - 48, 24, 4);
      }
      if (floor === 1) {
        ctx.fillStyle = PALETTE.danger;
        ctx.fillText('SẢNH TẦNG 1 — NGUY HIỂM (ZOMBIE SPAWN LIÊN TỤC)', 130, baseY - 38);
      }
    }

    // Rooms on this floor
    for (const room of Object.values(state.rooms)) {
      if (room.floor !== floor) continue;
      const rx = room.xStart * TILE_SIZE;
      const rw = (room.xEnd - room.xStart) * TILE_SIZE;

      ctx.fillStyle =
        room.kind === 'home'
          ? '#24223a'
          : room.kind === 'locked_vault'
            ? '#2c1e2a'
            : room.kind === 'npc_room'
              ? '#212b2f'
              : '#1f1d30';
      ctx.fillRect(rx, baseY - 46, rw, 46);

      if (room.kind === 'home') {
        ctx.fillStyle = PALETTE.water;
        ctx.fillRect(18, baseY - 12, 10, 12);
        if (state.home.rainCollector) {
          ctx.fillStyle =
            state.home.rainCollector.waterUnits > 0 ? PALETTE.cleanWater : PALETTE.detailLight;
          ctx.fillRect(20, baseY - 10, 6, 8);
        }
        // Bedside table + Survival Guidebook (Sổ tay sống sót, x=33)
        ctx.fillStyle = PALETTE.wood;
        ctx.fillRect(29, baseY - 11, 10, 11);
        ctx.fillStyle = PALETTE.warmLight;
        ctx.fillRect(30, baseY - 14, 8, 3);
        ctx.fillStyle = PALETTE.textMain;
        ctx.fillRect(31, baseY - 13, 6, 1);

        // Player Bed (x=52)
        ctx.fillStyle = PALETTE.wood;
        ctx.fillRect(42, baseY - 9, 22, 9);
        ctx.fillStyle = PALETTE.moss;
        ctx.fillRect(44, baseY - 11, 18, 4);
        ctx.fillStyle = PALETTE.textMain;
        ctx.fillRect(43, baseY - 12, 5, 3); // pillow

        // Bedside Radio Table (Đài Radio, x=70)
        ctx.fillStyle = PALETTE.wood;
        ctx.fillRect(66, baseY - 11, 10, 11);
        ctx.fillStyle = PALETTE.wallLight;
        ctx.fillRect(67, baseY - 16, 8, 5);
        ctx.fillStyle = PALETTE.textSub;
        ctx.fillRect(73, baseY - 21, 1, 5); // antenna
        ctx.fillStyle = Math.floor(animTime * 3) % 2 === 0 ? PALETTE.cleanWater : PALETTE.moss;
        ctx.fillRect(69, baseY - 14, 2, 2); // blinking LED

        // Stove (x=92)
        ctx.fillStyle = PALETTE.detailLight;
        ctx.fillRect(85, baseY - 16, 14, 16);
        ctx.fillStyle = PALETTE.warning;
        ctx.fillRect(87, baseY - 18, 10, 2);

        // 8-compartment storage cabinet (Tủ 8 ngăn, x=112..136)
        ctx.fillStyle = PALETTE.wood;
        ctx.fillRect(112, baseY - 22, 24, 22);
        ctx.strokeStyle = PALETTE.woodLight;
        ctx.strokeRect(112.5, baseY - 21.5, 23, 21);
        for (let row = 0; row < 4; row++) {
          for (let col = 0; col < 2; col++) {
            const dx = 114 + col * 11;
            const dy = baseY - 20 + row * 5;
            ctx.fillStyle = '#6f5538';
            ctx.fillRect(dx, dy, 9, 4);
            ctx.fillStyle = PALETTE.warmLight;
            ctx.fillRect(dx + 4, dy + 1, 2, 2);
          }
        }
      } else if (floor === 30 && room.kind === 'npc_room') {
        // Draw built NPC resting beds across 3002 & 3003
        const bedStartIdx = room.id === 'f30_3002' ? 0 : 5;
        for (let b = 0; b < 5; b++) {
          const bedNumber = bedStartIdx + b + 1;
          if (bedNumber <= state.home.restBedsBuilt) {
            const bx = rx + 8 + b * 24;
            ctx.fillStyle = PALETTE.wood;
            ctx.fillRect(bx, baseY - 8, 18, 8);
            ctx.fillStyle = PALETTE.cleanWater;
            ctx.fillRect(bx + 2, baseY - 10, 14, 4);
          }
        }
      } else {
        ctx.fillStyle = room.looted ? PALETTE.wall : PALETTE.wood;
        ctx.fillRect(rx + Math.floor(rw / 2) - 10, baseY - 18, 20, 18);
        ctx.fillStyle = room.looted ? PALETTE.wallLight : PALETTE.woodLight;
        ctx.fillRect(rx + Math.floor(rw / 2) - 8, baseY - 15, 16, 4);
        if (!room.looted) {
          ctx.fillStyle = PALETTE.warmLight;
          ctx.fillRect(rx + Math.floor(rw / 2) - 1, baseY - 22, 3, 3);
        }
      }

      ctx.font = '7px monospace';
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillText(room.name, rx + 4, baseY - 37);

      if (room.id !== 'f30_3003') {
        const doorX = room.doorTileX * TILE_SIZE;
        const isOpen = state.openDoors[room.id];
        ctx.fillStyle = PALETTE.wallLight;
        ctx.fillRect(doorX + 6, baseY - 48, 4, 20);

        if (!isOpen) {
          if (room.locked) {
            ctx.fillStyle = PALETTE.danger;
            ctx.fillRect(doorX + 5, baseY - 28, 6, 28);
          } else {
            ctx.fillStyle = PALETTE.wood;
            ctx.fillRect(doorX + 6, baseY - 28, 4, 28);
          }
        } else {
          ctx.fillStyle = 'rgba(184, 181, 209, 0.25)';
          ctx.fillRect(doorX + 6, baseY - 28, 4, 28);
        }
      }
    }
  }

  // Hallway Supply Crates (Hòm tiếp tế)
  for (const crate of state.supplyCrates) {
    const cy = floorToBaseY(crate.floor);
    if (cy < camY - 24 || cy > camY + LOGICAL_HEIGHT + 30) continue;
    const cx = Math.round(crate.x);
    ctx.fillStyle = PALETTE.wood;
    ctx.fillRect(cx - 7, cy - 11, 14, 11);
    ctx.strokeStyle = PALETTE.warmLight;
    ctx.strokeRect(cx - 6.5, cy - 10.5, 13, 10);
    ctx.fillStyle = PALETTE.warmLight;
    ctx.fillRect(cx - 2, cy - 8, 4, 2);
  }

  // Zombie corpses (collectible for rooftop furnace)
  for (const c of state.corpses) {
    const cy = floorToBaseY(c.floor);
    if (cy < camY - 24 || cy > camY + LOGICAL_HEIGHT + 30) continue;
    drawCorpseSprite(ctx, c.x, cy);
  }

  // NPCs
  for (const npc of state.npcs) {
    if (!npc.alive) continue;
    const ny = floorToBaseY(npc.floor);
    if (ny < camY - 24 || ny > camY + LOGICAL_HEIGHT + 30) continue;
    drawNpcSprite(ctx, npc.x, ny, npc.shirtColor);
    const nx = Math.round(npc.x);
    if (npc.recruited && npc.hunger < 15 && npc.waterBottlesToday < 5) {
      ctx.font = 'bold 7px monospace';
      ctx.fillStyle = Math.floor(animTime * 4) % 2 === 0 ? PALETTE.danger : PALETTE.warning;
      ctx.fillText('! ĐÓI & KHÁT', nx - 24, ny - 44);
    }
    ctx.font = '7px monospace';
    ctx.fillStyle = npc.recruited ? PALETTE.cleanWater : PALETTE.warmLight;
    ctx.fillText(npc.name, nx - 14, ny - 35);

    // Hunger (food) bar & Thirst (water) bar above NPC head
    const barW = 20;
    const barX = nx - 10;
    const foodRatio = Math.max(0, Math.min(1, npc.foodCansToday / Math.max(1, npc.foodCansNeeded)));
    const waterRatio = Math.max(0, Math.min(1, npc.waterBottlesToday / Math.max(1, npc.waterBottlesNeeded)));

    ctx.fillStyle = PALETTE.bgDarkest;
    ctx.fillRect(barX, ny - 32, barW, 3);
    ctx.fillStyle = foodRatio >= 1 ? '#74c69d' : foodRatio > 0 ? '#ff9f1c' : PALETTE.danger;
    ctx.fillRect(barX, ny - 32, Math.round(barW * foodRatio), 3);

    ctx.fillStyle = PALETTE.bgDarkest;
    ctx.fillRect(barX, ny - 28, barW, 3);
    ctx.fillStyle = waterRatio >= 1 ? PALETTE.cleanWater : waterRatio > 0 ? '#3a86ff' : PALETTE.danger;
    ctx.fillRect(barX, ny - 28, Math.round(barW * waterRatio), 3);
  }

  // Thrown decoys
  for (const d of decoys) {
    const dy = floorToBaseY(d.floor) - 5;
    ctx.fillStyle = Math.floor(animTime * 6) % 2 === 0 ? PALETTE.warning : PALETTE.danger;
    ctx.fillRect(Math.round(d.x) - 2, dy, 4, 4);
  }

  // Zombies
  for (const z of state.zombies) {
    const zy = floorToBaseY(z.floor);
    if (zy < camY - 24 || zy > camY + LOGICAL_HEIGHT + 30) continue;
    drawZombieSprite(ctx, z.x, zy, z.type, z.facing, animTime, z.state, z.hitFlash);

    if (z.state === 'chase' || z.state === 'attack') {
      ctx.fillStyle = PALETTE.danger;
      ctx.font = 'bold 8px monospace';
      ctx.fillText('!', Math.round(z.x) - 2, zy - 26);
    } else if (z.state === 'investigate' || z.state === 'look') {
      ctx.fillStyle = PALETTE.warning;
      ctx.font = 'bold 8px monospace';
      ctx.fillText('?', Math.round(z.x) - 2, zy - 26);
    }
    if (z.hp < z.maxHp) {
      ctx.fillStyle = PALETTE.bgDarkest;
      ctx.fillRect(Math.round(z.x) - 7, zy - 25, 14, 2);
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(Math.round(z.x) - 7, zy - 25, Math.round(14 * (z.hp / z.maxHp)), 2);
    }
  }

  // Player
  const py = floorToBaseY(state.player.floor);
  if (!hidePlayer) {
    drawPlayerSprite(
      ctx,
      state.player.x,
      py,
      state.player.facing,
      animTime,
      moving,
      state.player.sneaking,
      state.player.attackCooldown > 0.2,
      state.player.hurtFlash > 0
    );
  }

  // Rescue helicopter on Roof during cutscene
  if (helicopter) {
    const roofY = floorToBaseY(ROOF_FLOOR) + helicopter.yOffset;
    drawHelicopterSprite(ctx, helicopter.x, roofY, helicopter.rotorPhase, helicopter.variant ?? 'rescue');
  }

  // Particles
  for (const p of particles) {
    const pBaseY = floorToBaseY(p.floor) + p.yOffset;
    ctx.fillStyle = p.color;
    ctx.globalAlpha = Math.max(0, 1 - p.age / p.duration);
    ctx.fillRect(Math.round(p.x), Math.round(pBaseY), p.size, p.size);
  }
  ctx.globalAlpha = 1;

  // Floating damage / CRIT text
  for (const ft of floatingTexts) {
    const fBaseY = floorToBaseY(ft.floor) + ft.yOffset - ft.age * 16;
    ctx.globalAlpha = Math.max(0, 1 - ft.age / ft.duration);
    ctx.font = 'bold 8px monospace';
    ctx.fillStyle = PALETTE.bgDarkest;
    ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(fBaseY) + 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, Math.round(ft.x), Math.round(fBaseY));
  }
  ctx.globalAlpha = 1;

  // Bullet tracers
  for (const tr of tracers) {
    const ty = floorToBaseY(tr.floor) - 13;
    const alpha = Math.max(0, 1 - tr.age / tr.duration);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = PALETTE.warmLight;
    ctx.fillRect(Math.round(tr.x1) - 2, ty - 2, 5, 4);
    ctx.strokeStyle = tr.isShotgun ? PALETTE.warning : PALETTE.warmLight;
    ctx.lineWidth = tr.isShotgun ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(tr.x1), ty);
    ctx.lineTo(Math.round(tr.x2), ty);
    ctx.stroke();
    ctx.restore();
  }

  // Noise rings
  for (const ring of noise.rings) {
    const t = ring.age / ring.duration;
    const r = Math.max(4, ring.maxRadius * t);
    ctx.strokeStyle = ring.color;
    ctx.globalAlpha = Math.max(0, (1 - t) * 0.7);
    ctx.beginPath();
    ctx.arc(Math.round(ring.x), Math.round(ring.y), Math.round(r), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Darkness + Flashlight Cone Overlay
  const isBlackout = state.activeEvent?.effects.some((e) => e.type === 'blackout') ?? false;
  const isEveningDark = state.clock >= TIME_SUNSET_MIN;
  const darkAlpha = isBlackout && isEveningDark ? 0.8 : isEveningDark ? 0.65 : isBlackout ? 0.52 : 0;

  if (darkAlpha > 0) {
    ctx.fillStyle = `rgba(10, 9, 18, ${darkAlpha})`;
    ctx.fillRect(camX, camY, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    if (state.player.flashlightOn && state.player.batteryCharge > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createRadialGradient(
        state.player.x + state.player.facing * 26,
        py - 12,
        6,
        state.player.x + state.player.facing * 52,
        py - 12,
        105
      );
      grad.addColorStop(0, 'rgba(255, 209, 102, 0.36)');
      grad.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(state.player.x + state.player.facing * 48, py - 12, 105, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(184, 181, 209, 0.12)';
      ctx.beginPath();
      ctx.arc(state.player.x, py - 12, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();

  // Screen-space Mini Tower Radar (right edge: Roof + Floors 30..1)
  const rx = LOGICAL_WIDTH - 22;
  const ry = 25;
  const rowH = 6;
  const totalH = 31 * rowH + 4;
  ctx.fillStyle = 'rgba(15, 14, 23, 0.84)';
  ctx.fillRect(rx - 2, ry - 2, 20, totalH);
  ctx.strokeStyle = PALETTE.wallLight;
  ctx.strokeRect(rx - 1.5, ry - 1.5, 19, totalH - 1);

  for (let f = ROOF_FLOOR; f >= MIN_FLOOR; f--) {
    const idx = ROOF_FLOOR - f;
    const fy = ry + idx * rowH;
    const isPlayer = state.player.floor === f;
    const hasNpc = state.npcs.some((n) => n.alive && !n.recruited && n.floor === f);
    const hasCrate = state.supplyCrates.some((c) => c.floor === f);
    const zCount = state.zombies.filter((z) => z.floor === f).length;

    ctx.fillStyle = isPlayer
      ? PALETTE.warmLight
      : f >= 29
        ? '#264f42'
        : zCount >= 5
          ? '#5b222a'
          : '#252338';
    ctx.fillRect(rx, fy, 16, rowH - 1);

    if (hasNpc) {
      ctx.fillStyle = PALETTE.cleanWater;
      ctx.fillRect(rx + 2, fy + 1, 3, 3);
    }
    if (hasCrate) {
      ctx.fillStyle = PALETTE.warning;
      ctx.fillRect(rx + 6, fy + 1, 3, 3);
    }
    if (zCount > 0 && !isPlayer) {
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(rx + 11, fy + 1, Math.min(4, Math.ceil(zCount / 4)), 3);
    }
    if (isPlayer || f === ROOF_FLOOR || f === MAX_FLOOR || f === 1 || f % 5 === 0) {
      ctx.font = '5px monospace';
      ctx.fillStyle = isPlayer ? PALETTE.bgDarkest : PALETTE.textSub;
      ctx.fillText(f === ROOF_FLOOR ? 'M' : `${f}`, rx + 1, fy + 4);
    }
  }
}
