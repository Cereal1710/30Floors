import {
  BRIDGE_FLOOR,
  FLOOR_HEIGHT_PX,
  FLOOR_TILES_WIDTH,
  HOTEL_F1_LOCKED_DOOR_X,
  HOTEL_OFFSET_TILES,
  HOTEL_ROOF_FLOOR,
  HOTEL_STAIRS_TILE_X,
  HOTEL_TILES_WIDTH,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MIN_FLOOR,
  PALETTE,
  POLICE_CAR_X,
  ROOF_FLOOR,
  STAIRS_TILE_X,
  STREET_MIN_X,
  TILE_SIZE
} from '../config';
import {
  drawCorpseSprite,
  drawHelicopterSprite,
  drawNpcSprite,
  drawPlayerSprite,
  drawZombieSprite
} from '../core/sprites';
import { getHotelLockerPositions } from '../systems/building';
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
    night: number;
  }> = [
    { t: 0, top: [10, 9, 20], bottom: [16, 15, 32], night: 1.0 }, // 00:00 nửa đêm
    { t: 270, top: [16, 15, 34], bottom: [28, 25, 54], night: 0.85 }, // 04:30 khuya
    { t: 330, top: [58, 52, 96], bottom: [148, 92, 118], night: 0.35 }, // 05:30 bình minh
    { t: 380, top: [72, 146, 214], bottom: [134, 198, 242], night: 0.0 }, // 06:20 sáng xanh tươi
    { t: 720, top: [52, 128, 208], bottom: [104, 182, 238], night: 0.0 }, // 12:00 trưa
    { t: 970, top: [64, 102, 166], bottom: [118, 148, 196], night: 0.0 }, // 16:10 chiều
    { t: 1050, top: [74, 54, 108], bottom: [164, 92, 114], night: 0.35 }, // 17:30 hoàng hôn
    { t: 1110, top: [26, 24, 52], bottom: [52, 42, 78], night: 0.75 }, // 18:30 chạng vạng
    { t: 1160, top: [11, 10, 22], bottom: [18, 17, 34], night: 1.0 }, // 19:20 tối đen
    { t: 1440, top: [10, 9, 20], bottom: [16, 15, 32], night: 1.0 } // 24:00 nửa đêm
  ];

  const c = ((clock % 1440) + 1440) % 1440;
  for (let i = 0; i < stops.length - 1; i++) {
    const s0 = stops[i];
    const s1 = stops[i + 1];
    if (c >= s0.t && c <= s1.t) {
      const f = (c - s0.t) / Math.max(1, s1.t - s0.t);
      const nightFactor = s0.night + (s1.night - s0.night) * f;
      return {
        top: lerpRgb(s0.top, s1.top, f),
        bottom: lerpRgb(s0.bottom, s1.bottom, f),
        nightFactor
      };
    }
  }
  return { top: 'rgb(10, 9, 20)', bottom: 'rgb(16, 15, 32)', nightFactor: 1 };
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
  const hotelStartPx = HOTEL_OFFSET_TILES * TILE_SIZE;
  const hotelWidthPx = HOTEL_TILES_WIDTH * TILE_SIZE;
  const drawMain = camX < worldWidthPx + 16;
  const drawHotel = camX + LOGICAL_WIDTH > hotelStartPx - 16;
  const drawBridge = camX < hotelStartPx + 16 && camX + LOGICAL_WIDTH > worldWidthPx - 16;

  // Apocalyptic street scene below Floor 1 (ruins, rubble, and bodies on the road)
  const groundTopY = floorToBaseY(MIN_FLOOR) + 16;
  const viewBottomY = camY + LOGICAL_HEIGHT + 32;
  if (groundTopY < viewBottomY) {
    const startX = Math.floor(camX) - 16;
    const widthX = LOGICAL_WIDTH + 32;

    // Sidewalk & curb directly below Floor 1
    ctx.fillStyle = PALETTE.wall;
    ctx.fillRect(startX, groundTopY, widthX, 14);
    ctx.fillStyle = PALETTE.wallLight;
    ctx.fillRect(startX, groundTopY, widthX, 2);
    ctx.fillStyle = '#3b3857';
    ctx.fillRect(startX, groundTopY + 12, widthX, 2);

    // Cracked asphalt road
    ctx.fillStyle = '#14131f';
    ctx.fillRect(startX, groundTopY + 14, widthX, viewBottomY - (groundTopY + 14));

    // Broken dashed road markings
    const laneY = groundTopY + 34;
    if (laneY < viewBottomY) {
      ctx.fillStyle = '#4e4b66';
      const firstDash = Math.floor(startX / 36) * 36;
      for (let dx = firstDash; dx < startX + widthX; dx += 36) {
        if (((dx / 36) & 3) === 2) continue; // missing/broken stripe
        ctx.fillRect(dx, laneY, 18, 2);
      }
    }

    // Distant ruined alley silhouettes in the gap between the 2 buildings
    if (drawBridge) {
      ctx.fillStyle = '#1b1a2a';
      ctx.fillRect(worldWidthPx + 6, groundTopY - 26, 34, 26);
      ctx.fillRect(worldWidthPx + 48, groundTopY - 18, 42, 18);
      ctx.fillRect(worldWidthPx + 96, groundTopY - 32, 26, 32);
      // Broken streetlamp between buildings
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(worldWidthPx + 62, groundTopY - 30, 2, 30);
      ctx.fillRect(worldWidthPx + 62, groundTopY - 30, 8, 2);
    }

    // Rubble piles, wrecked cars & dead bodies lying on the road (horizontally culled)
    const firstProp = Math.floor(startX / 64) * 64;
    for (let px = firstProp; px < startX + widthX; px += 64) {
      if (px < STREET_MIN_X || px > hotelStartPx + hotelWidthPx) continue;
      const hash = Math.abs((px * 73856093) ^ 19349663) % 10;

      if (hash <= 3) {
        // Rubble / debris pile
        const ry = groundTopY + 10 + (hash % 3) * 8;
        ctx.fillStyle = PALETTE.wallLight;
        ctx.fillRect(px + 6, ry, 18, 6);
        ctx.fillStyle = PALETTE.detailLight;
        ctx.fillRect(px + 10, ry - 4, 10, 4);
        ctx.fillStyle = PALETTE.wood;
        ctx.fillRect(px + 4, ry + 3, 12, 2); // broken plank
      } else if (hash <= 6) {
        // Dead body lying on the road + dark stain
        const by = groundTopY + 18 + (hash % 3) * 10;
        ctx.fillStyle = '#3d151d';
        ctx.fillRect(px + 12, by + 2, 14, 5);
        // Body torso & legs
        ctx.fillStyle = hash === 4 ? '#5c6b73' : hash === 5 ? '#6b4f3a' : '#2d6a4f';
        ctx.fillRect(px + 14, by, 10, 4);
        ctx.fillStyle = '#252338';
        ctx.fillRect(px + 24, by + 1, 7, 3); // legs
        ctx.fillStyle = '#b8a99a';
        ctx.fillRect(px + 10, by + 1, 4, 3); // head
      } else if (hash === 7 || hash === 8) {
        // Burned/wrecked car frame on the street
        const cy = groundTopY + 20;
        ctx.fillStyle = '#232136';
        ctx.fillRect(px + 4, cy - 8, 32, 10);
        ctx.fillStyle = '#35324d';
        ctx.fillRect(px + 10, cy - 14, 18, 6);
        ctx.fillStyle = PALETTE.bgDarkest;
        ctx.fillRect(px + 7, cy + 1, 6, 4);
        ctx.fillRect(px + 26, cy + 1, 6, 4);
        ctx.fillStyle = PALETTE.wallLight;
        ctx.fillRect(px + 38, cy + 2, 8, 3); // rubble next to car
      } else {
        // Fallen concrete slab + body beside it
        const by = groundTopY + 24;
        ctx.fillStyle = PALETTE.wall;
        ctx.fillRect(px + 8, by - 4, 20, 6);
        ctx.fillStyle = '#3d151d';
        ctx.fillRect(px + 28, by + 1, 10, 4);
        ctx.fillStyle = '#7b789c';
        ctx.fillRect(px + 30, by - 1, 8, 3);
      }
    }
  }

  for (let floor = MIN_FLOOR; floor <= ROOF_FLOOR; floor++) {
    const baseY = floorToBaseY(floor);
    if (baseY < camY - 24 || baseY - FLOOR_HEIGHT_PX > camY + LOGICAL_HEIGHT + 24) {
      continue;
    }

    if (drawMain) {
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

      // Landing sign for exterior stairs to Hotel Roof
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillRect(670, baseY - 22, 12, 22);
      ctx.font = '6px monospace';
      ctx.fillText('THANG KS [S]', 644, baseY - 26);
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
      if (floor === 1) {
        // Leave an open exit doorway on the left wall of Main Building Floor 1
        ctx.fillRect(8, baseY - 48, 8, 16);
        ctx.fillRect(8, baseY, 8, 16);
        ctx.fillStyle = PALETTE.cleanWater;
        ctx.fillRect(8, baseY - 32, 3, 32);
        ctx.font = '6px monospace';
        ctx.fillText('RA PHỐ', 18, baseY - 34);
      } else {
        ctx.fillRect(8, baseY - 48, 8, 64);
      }
      ctx.fillStyle = PALETTE.wallLight;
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
    }

    // Skybridge connecting Main Building and Hotel at Floor 12
    if (floor === BRIDGE_FLOOR && drawBridge) {
      const bx = worldWidthPx - 16;
      const bw = hotelStartPx - worldWidthPx + 32;
      ctx.fillStyle = '#232136';
      ctx.fillRect(bx, baseY - 38, bw, 38);
      ctx.fillStyle = PALETTE.wall;
      ctx.fillRect(bx, baseY, bw, 16);
      ctx.fillStyle = PALETTE.wallLight;
      ctx.fillRect(bx, baseY, bw, 2);
      ctx.fillRect(bx, baseY - 40, bw, 4);
      // Skybridge windows
      for (let wx = worldWidthPx + 8; wx < hotelStartPx - 12; wx += 28) {
        ctx.fillStyle = sky.bottom;
        ctx.fillRect(wx, baseY - 28, 16, 14);
        ctx.strokeStyle = PALETTE.detailLight;
        ctx.strokeRect(wx + 0.5, baseY - 27.5, 15, 13);
      }
      ctx.font = '7px monospace';
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillText('HÀNH LANG T.12 ↔ KS', worldWidthPx + 18, baseY - 32);
    }

    // Right-side Hotel building (Floors 1..20 + Survivor Base Roof at 21)
    if (drawHotel && floor <= HOTEL_ROOF_FLOOR) {
      if (floor === HOTEL_ROOF_FLOOR) {
        // Survivor Base on Hotel Roof — full camp with tents, campfire, cooking stove, water boiler
        ctx.fillStyle = PALETTE.wall;
        ctx.fillRect(hotelStartPx + 8, baseY, hotelWidthPx - 16, 16);
        ctx.fillStyle = PALETTE.wallLight;
        ctx.fillRect(hotelStartPx + 8, baseY, hotelWidthPx - 16, 3);
        ctx.fillStyle = PALETTE.detailLight;
        ctx.fillRect(hotelStartPx + 16, baseY - 14, hotelWidthPx - 32, 2);
        for (let rx = hotelStartPx + 24; rx < hotelStartPx + hotelWidthPx - 24; rx += 24) {
          ctx.fillRect(rx, baseY - 14, 2, 14);
        }

        // Multiple tents across the camp (left & right wings)
        const tents = [
          { dx: 42, w: 50, h: 28, body: '#2d6a4f', trim: '#74c69d' },
          { dx: 102, w: 42, h: 22, body: '#355070', trim: '#7b789c' },
          { dx: 154, w: 44, h: 24, body: '#6b4f3a', trim: '#c9a66b' },
          { dx: 420, w: 48, h: 26, body: '#8d6e4a', trim: '#ffd166' },
          { dx: 478, w: 42, h: 22, body: '#b5651d', trim: '#ff9f1c' },
          { dx: 530, w: 48, h: 26, body: '#4a4766', trim: '#e63946' }
        ];
        for (const t of tents) {
          const tx = hotelStartPx + t.dx;
          ctx.fillStyle = t.body;
          ctx.fillRect(tx, baseY - t.h, t.w, t.h);
          ctx.fillStyle = t.trim;
          ctx.fillRect(tx + 2, baseY - t.h - 2, t.w - 4, 3);
          // Tent entrance flap
          ctx.fillStyle = '#141320';
          ctx.fillRect(tx + Math.floor(t.w / 2) - 5, baseY - 14, 10, 14);
        }
        // Medical / Rest tent on rightmost wing (sleep spot)
        ctx.fillStyle = PALETTE.danger;
        ctx.fillRect(hotelStartPx + 551, baseY - 22, 6, 2);
        ctx.fillRect(hotelStartPx + 553, baseY - 24, 2, 6);
        ctx.font = '6px monospace';
        ctx.fillStyle = PALETTE.warmLight;
        ctx.fillText('Lều nghỉ [E]', hotelStartPx + 532, baseY - 30);

        // Campfire (x = hotelStartPx + 236)
        const fireX = hotelStartPx + 236;
        ctx.fillStyle = PALETTE.wood;
        ctx.fillRect(fireX - 18, baseY - 5, 10, 5); // sitting log left
        ctx.fillRect(fireX + 10, baseY - 5, 10, 5); // sitting log right
        ctx.fillStyle = '#5a4332';
        ctx.fillRect(fireX - 7, baseY - 4, 14, 4);
        ctx.fillStyle = PALETTE.detailLight;
        ctx.fillRect(fireX - 8, baseY - 2, 16, 2); // stone ring
        const flameFlicker = Math.floor(animTime * 8) % 2 === 0;
        ctx.fillStyle = flameFlicker ? PALETTE.warning : PALETTE.danger;
        ctx.fillRect(fireX - 4, baseY - 12, 8, 8);
        ctx.fillStyle = PALETTE.warmLight;
        ctx.fillRect(fireX - 2, baseY - (flameFlicker ? 14 : 11), 4, 6);
        ctx.font = '6px monospace';
        ctx.fillStyle = PALETTE.warmLight;
        ctx.fillText('Lửa trại', fireX - 14, baseY - 18);

        // Camp Cooking Stove (x = hotelStartPx + 286)
        const stoveX = hotelStartPx + 286;
        ctx.fillStyle = PALETTE.detailLight;
        ctx.fillRect(stoveX - 9, baseY - 16, 18, 16);
        ctx.fillStyle = PALETTE.warning;
        ctx.fillRect(stoveX - 7, baseY - 18, 14, 2);
        ctx.fillStyle = '#35324d';
        ctx.fillRect(stoveX - 6, baseY - 23, 12, 5); // cooking pot
        ctx.fillStyle = PALETTE.textSub;
        ctx.fillText('Bếp nấu', stoveX - 13, baseY - 26);

        // Camp Water Boiler (x = hotelStartPx + 338)
        const boilX = hotelStartPx + 338;
        ctx.fillStyle = PALETTE.detailLight;
        ctx.fillRect(boilX - 10, baseY - 20, 20, 20);
        ctx.fillStyle = state.roof.boilQueue > 0 ? PALETTE.warning : PALETTE.water;
        ctx.fillRect(boilX - 7, baseY - 17, 14, 10);
        ctx.fillStyle = PALETTE.cleanWater;
        ctx.fillRect(boilX - 2, baseY - 23, 4, 3);
        ctx.fillText(
          `Nồi nước (${state.roof.readyCleanWater})`,
          boilX - 20,
          baseY - 26
        );

        // Supply crates & water barrels
        ctx.fillStyle = PALETTE.woodLight;
        ctx.fillRect(hotelStartPx + 382, baseY - 12, 16, 12);
        ctx.fillRect(hotelStartPx + 400, baseY - 8, 12, 8);
        ctx.fillStyle = PALETTE.water;
        ctx.fillRect(hotelStartPx + 592, baseY - 22, 18, 22);

        ctx.font = 'bold 8px monospace';
        ctx.fillStyle = PALETTE.cleanWater;
        ctx.fillText('CĂN CỨ NGƯỜI SỐNG SÓT (NÓC KHÁCH SẠN)', hotelStartPx + 230, baseY - 40);

        // Exterior staircase base at left edge of Hotel Roof (x = hotelStartPx + 28 = 860)
        ctx.fillStyle = PALETTE.detailLight;
        ctx.fillRect(hotelStartPx + 22, baseY - 22, 12, 22);
        ctx.font = '6px monospace';
        ctx.fillStyle = PALETTE.warmLight;
        ctx.fillText('LÊN MÁI T.30 [W]', hotelStartPx + 14, baseY - 26);
      } else {
        // Hotel interior floor
        ctx.fillStyle = floor === 1 ? '#1e1b29' : '#211d30';
        ctx.fillRect(hotelStartPx + 16, baseY - 48, hotelWidthPx - 32, 48);
        ctx.fillStyle = floor === 1 ? '#292438' : '#2a243b';
        ctx.fillRect(hotelStartPx + 16, baseY - 48, hotelWidthPx - 32, 16);
        // Reddish hotel carpet runner on floors 2..20
        if (floor >= 2) {
          ctx.fillStyle = '#4f2432';
          ctx.fillRect(hotelStartPx + 16, baseY - 2, hotelWidthPx - 32, 2);
        }
        // Floor & outer walls
        ctx.fillStyle = PALETTE.wall;
        ctx.fillRect(hotelStartPx + 16, baseY, hotelWidthPx - 32, 16);
        ctx.fillStyle = PALETTE.wallLight;
        ctx.fillRect(hotelStartPx + 16, baseY, hotelWidthPx - 32, 2);
        ctx.fillRect(hotelStartPx + 8, baseY - 48, 8, 64);
        ctx.fillRect(hotelStartPx + hotelWidthPx - 16, baseY - 48, 8, 64);
        // Leave skybridge opening on left wall of Hotel Floor 12
        if (floor === BRIDGE_FLOOR) {
          ctx.fillStyle = '#232136';
          ctx.fillRect(hotelStartPx + 8, baseY - 38, 8, 38);
          ctx.fillRect(worldWidthPx - 16, baseY - 38, 8, 38);
        }

        // Hotel Stairwell
        const hsx = HOTEL_STAIRS_TILE_X * TILE_SIZE;
        ctx.fillStyle = '#141320';
        ctx.fillRect(hsx, baseY - 48, TILE_SIZE * 2, 48);
        ctx.fillStyle = PALETTE.woodLight;
        for (let step = 0; step < 6; step++) {
          ctx.fillRect(hsx + 2 + step * 4, baseY - 6 - step * 7, 10, 2);
        }
        ctx.font = '7px monospace';
        ctx.fillStyle = floor === 1 ? PALETTE.cleanWater : PALETTE.warmLight;
        ctx.fillText(`KS.${floor}`, hsx + 3, baseY - 38);

        if (floor === 1) {
          // Locked & barricaded Hotel Floor 1 exterior door on the left wall
          const hDoorX = HOTEL_F1_LOCKED_DOOR_X - 4;
          ctx.fillStyle = PALETTE.wood;
          ctx.fillRect(hDoorX - 4, baseY - 32, 8, 32);
          ctx.fillStyle = PALETTE.woodLight;
          ctx.fillRect(hDoorX - 5, baseY - 24, 10, 3);
          ctx.fillRect(hDoorX - 5, baseY - 14, 10, 3);
          ctx.fillStyle = PALETTE.danger;
          ctx.fillRect(hDoorX - 1, baseY - 19, 4, 4);
          ctx.font = '6px monospace';
          ctx.fillText('KHÓA', hDoorX + 8, baseY - 24);

          ctx.fillStyle = PALETTE.cleanWater;
          ctx.fillText('NHÀ KHO KHÁCH SẠN — 8 TỦ × 120 Ô (AN TOÀN)', hotelStartPx + 28, baseY - 38);
          const lockers = getHotelLockerPositions();
          for (const lk of lockers) {
            const lx = Math.round(lk.x) - 10;
            const near = state.player.floor === 1 && Math.abs(state.player.x - lk.x) <= 22;
            ctx.fillStyle = PALETTE.wood;
            ctx.fillRect(lx, baseY - 24, 20, 24);
            ctx.strokeStyle = near ? PALETTE.warmLight : PALETTE.woodLight;
            ctx.strokeRect(lx + 0.5, baseY - 23.5, 19, 23);
            ctx.fillStyle = PALETTE.detailLight;
            ctx.fillRect(lx + 3, baseY - 19, 14, 6);
            ctx.fillRect(lx + 3, baseY - 10, 14, 6);
            ctx.font = '6px monospace';
            ctx.fillStyle = near ? PALETTE.warmLight : PALETTE.textMain;
            ctx.fillText(`#${lk.index + 1}`, lx + 5, baseY - 26);
          }
        }
      }
    }

    // Outdoor Street to the left of Main Building Floor 1: wrecked/burned cars & Police Car
    if (floor === 1 && camX < 24) {
      const stStart = STREET_MIN_X - 16;
      const stW = 24 - stStart;
      // Street surface & curb at Floor 1 level
      ctx.fillStyle = PALETTE.wall;
      ctx.fillRect(stStart, baseY, stW, 16);
      ctx.fillStyle = PALETTE.wallLight;
      ctx.fillRect(stStart, baseY, stW, 2);

      // Wrecked & burned cars along the street
      const streetCars = [
        { x: -75, burned: true },
        { x: -155, burned: false },
        { x: -235, burned: true },
        { x: -315, burned: false },
        { x: -510, burned: true }
      ];
      for (const car of streetCars) {
        if (car.x < camX - 60 || car.x > camX + LOGICAL_WIDTH + 60) continue;
        // Car chassis
        ctx.fillStyle = car.burned ? '#1c1824' : '#32304a';
        ctx.fillRect(car.x - 20, baseY - 11, 40, 11);
        ctx.fillStyle = car.burned ? '#292233' : '#4a4766';
        ctx.fillRect(car.x - 12, baseY - 19, 22, 8);
        // Wheels
        ctx.fillStyle = PALETTE.bgDarkest;
        ctx.fillRect(car.x - 15, baseY - 3, 7, 4);
        ctx.fillRect(car.x + 8, baseY - 3, 7, 4);
        if (car.burned) {
          const fl = Math.floor(animTime * 7 + car.x) % 2 === 0;
          ctx.fillStyle = fl ? PALETTE.warning : PALETTE.danger;
          ctx.fillRect(car.x - 6, baseY - 22, 6, 5);
          ctx.fillStyle = PALETTE.detailLight;
          ctx.fillRect(car.x - 5, baseY - (fl ? 28 : 25), 4, 3);
        } else {
          // Cracked windshield
          ctx.fillStyle = PALETTE.textSub;
          ctx.fillRect(car.x - 10, baseY - 17, 6, 5);
          ctx.fillRect(car.x + 2, baseY - 17, 6, 5);
        }
      }

      // Police Car at POLICE_CAR_X with weapon chest
      if (POLICE_CAR_X >= camX - 70 && POLICE_CAR_X <= camX + LOGICAL_WIDTH + 70) {
        const px = POLICE_CAR_X;
        ctx.fillStyle = '#1d2d44';
        ctx.fillRect(px - 22, baseY - 12, 44, 12);
        ctx.fillStyle = PALETTE.textMain;
        ctx.fillRect(px - 10, baseY - 12, 20, 9); // white police doors
        ctx.fillStyle = '#1d2d44';
        ctx.fillRect(px - 13, baseY - 20, 24, 8);
        // Flashing red/blue siren bar
        const sirenFlip = Math.floor(animTime * 5) % 2 === 0;
        ctx.fillStyle = sirenFlip ? PALETTE.danger : PALETTE.water;
        ctx.fillRect(px - 5, baseY - 23, 5, 3);
        ctx.fillStyle = sirenFlip ? PALETTE.water : PALETTE.danger;
        ctx.fillRect(px, baseY - 23, 5, 3);
        // Wheels
        ctx.fillStyle = PALETTE.bgDarkest;
        ctx.fillRect(px - 16, baseY - 3, 7, 4);
        ctx.fillRect(px + 9, baseY - 3, 7, 4);

        // Weapon Chest next to/behind police car
        const nearChest = state.player.floor === 1 && Math.abs(state.player.x - px) <= 28;
        ctx.fillStyle = PALETTE.wood;
        ctx.fillRect(px + 25, baseY - 10, 14, 10);
        ctx.strokeStyle = nearChest ? PALETTE.warmLight : PALETTE.woodLight;
        ctx.strokeRect(px + 25.5, baseY - 9.5, 13, 9);
        ctx.fillStyle = PALETTE.warmLight;
        ctx.fillRect(px + 30, baseY - 7, 4, 2);

        ctx.font = 'bold 6px monospace';
        ctx.fillStyle = PALETTE.water;
        ctx.fillText('XE CẢNH SÁT', px - 20, baseY - 26);
      }
    }

    // Rooms on this floor
    for (const room of Object.values(state.rooms)) {
      if (room.floor !== floor) continue;
      const rx = room.xStart * TILE_SIZE;
      const rw = (room.xEnd - room.xStart) * TILE_SIZE;
      if (rx + rw < camX - 16 || rx > camX + LOGICAL_WIDTH + 16) continue;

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
      } else if (room.kind === 'hotel_room') {
        // Hotel room interior: bed + headboard + lamp + wardrobe + window
        ctx.fillStyle = PALETTE.wood;
        ctx.fillRect(rx + 10, baseY - 9, 24, 9);
        ctx.fillStyle = PALETTE.danger;
        ctx.fillRect(rx + 12, baseY - 11, 20, 4);
        ctx.fillStyle = PALETTE.textMain;
        ctx.fillRect(rx + 11, baseY - 12, 6, 3); // pillow
        // Nightstand & warm lamp
        ctx.fillStyle = PALETTE.woodLight;
        ctx.fillRect(rx + 38, baseY - 10, 8, 10);
        ctx.fillStyle = PALETTE.warmLight;
        ctx.fillRect(rx + 40, baseY - 15, 4, 4);
        // Wardrobe
        ctx.fillStyle = '#5a4332';
        ctx.fillRect(rx + rw - 24, baseY - 22, 14, 22);
        ctx.strokeStyle = PALETTE.woodLight;
        ctx.strokeRect(rx + rw - 23.5, baseY - 21.5, 13, 21);
        // Hotel window
        ctx.fillStyle = sky.bottom;
        ctx.fillRect(rx + Math.floor(rw / 2) - 6, baseY - 32, 12, 12);
        ctx.strokeStyle = PALETTE.woodLight;
        ctx.strokeRect(rx + Math.floor(rw / 2) - 5.5, baseY - 31.5, 11, 11);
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

  // Exterior diagonal steel staircase connecting Hotel Roof (21, x=860) <-> Main Roof (31, x=676)
  const topRoofY = floorToBaseY(ROOF_FLOOR);
  const botRoofY = floorToBaseY(HOTEL_ROOF_FLOOR);
  if (
    camX + LOGICAL_WIDTH > 650 &&
    camX < 885 &&
    botRoofY >= camY - 24 &&
    topRoofY <= camY + LOGICAL_HEIGHT + 24
  ) {
    const x1 = 860;
    const y1 = botRoofY;
    const x2 = 676;
    const y2 = topRoofY;
    ctx.strokeStyle = PALETTE.detailLight;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1 - 5, y1);
    ctx.lineTo(x2 - 5, y2);
    ctx.moveTo(x1 + 5, y1);
    ctx.lineTo(x2 + 5, y2);
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.strokeStyle = PALETTE.warmLight;
    const steps = 40;
    ctx.beginPath();
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const sx = x1 + (x2 - x1) * t;
      const sy = y1 + (y2 - y1) * t;
      ctx.moveTo(sx - 5, sy);
      ctx.lineTo(sx + 5, sy);
    }
    ctx.stroke();
  }

  // Hallway Supply Crates (Hòm tiếp tế)
  for (const crate of state.supplyCrates) {
    if (crate.x < camX - 24 || crate.x > camX + LOGICAL_WIDTH + 24) continue;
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
    if (c.x < camX - 24 || c.x > camX + LOGICAL_WIDTH + 24) continue;
    const cy = floorToBaseY(c.floor);
    if (cy < camY - 24 || cy > camY + LOGICAL_HEIGHT + 30) continue;
    drawCorpseSprite(ctx, c.x, cy);
  }

  // NPCs
  for (const npc of state.npcs) {
    if (!npc.alive) continue;
    if (npc.x < camX - 36 || npc.x > camX + LOGICAL_WIDTH + 36) continue;
    const ny = floorToBaseY(npc.floor);
    if (ny < camY - 24 || ny > camY + LOGICAL_HEIGHT + 30) continue;
    drawNpcSprite(
      ctx,
      npc.x,
      ny,
      npc.shirtColor,
      animTime,
      Boolean(npc.recruited && (npc.wanderDir ?? 0) !== 0),
      npc.facing ?? 1
    );
    const nx = Math.round(npc.x);
    if (npc.location === 'hotel_base') {
      ctx.font = '7px monospace';
      ctx.fillStyle = PALETTE.cleanWater;
      ctx.fillText(npc.name, nx - 16, ny - 35);
      ctx.font = '6px monospace';
      ctx.fillStyle = PALETTE.moss;
      ctx.fillRect(nx - 12, ny - 32, 24, 6);
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillText('Tự túc', nx - 10, ny - 27);
      continue;
    }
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
    if (z.x < camX - 24 || z.x > camX + LOGICAL_WIDTH + 24) continue;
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
      state.player.hurtFlash > 0,
      Boolean(state.player.headlampOn)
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
  const isEveningDark = sky.nightFactor >= 0.45;
  const darkAlpha = isBlackout && isEveningDark ? 0.8 : isEveningDark ? 0.65 : isBlackout ? 0.52 : 0;

  if (darkAlpha > 0) {
    ctx.fillStyle = `rgba(10, 9, 18, ${darkAlpha})`;
    ctx.fillRect(camX, camY, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Survivor Base Campfire warm glow (lights up the entire Hotel Roof camp, fading with distance)
    const fireX = hotelStartPx + 236;
    const fireY = floorToBaseY(HOTEL_ROOF_FLOOR) - 10;
    const fireRadius = 380 + Math.sin(animTime * 6) * 8;
    if (
      camX + LOGICAL_WIDTH > fireX - fireRadius &&
      camX < fireX + fireRadius &&
      camY + LOGICAL_HEIGHT > fireY - fireRadius &&
      camY < fireY + fireRadius
    ) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fireGrad = ctx.createRadialGradient(fireX, fireY, 8, fireX, fireY, fireRadius);
      fireGrad.addColorStop(0, 'rgba(255, 185, 95, 0.58)');
      fireGrad.addColorStop(0.28, 'rgba(255, 160, 75, 0.36)');
      fireGrad.addColorStop(0.62, 'rgba(255, 140, 65, 0.14)');
      fireGrad.addColorStop(1, 'rgba(255, 140, 65, 0)');
      ctx.fillStyle = fireGrad;
      ctx.beginPath();
      ctx.arc(fireX, fireY, fireRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if ((state.player.flashlightOn || state.player.headlampOn) && state.player.batteryCharge > 0) {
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
}
