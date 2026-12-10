import { PALETTE } from '../config';
import { ZombieType } from '../types';

export function drawPlayerSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: -1 | 1,
  animTime: number,
  moving: boolean,
  sneaking: boolean,
  attacking: boolean,
  hurt: boolean
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const bob = moving ? (Math.floor(animTime * (sneaking ? 4 : 9)) % 2 === 0 ? 0 : -1) : 0;
  const crouch = sneaking ? 2 : 0;

  ctx.save();
  ctx.translate(px, py);
  if (facing === -1) {
    ctx.scale(-1, 1);
  }

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(-5, -1, 10, 2);

  // Legs
  const stride = moving ? Math.round(Math.sin(animTime * (sneaking ? 5 : 12)) * 2) : 0;
  ctx.fillStyle = hurt ? PALETTE.danger : '#2e2c47';
  ctx.fillRect(-3 + stride, -7 + crouch, 2, 7 - crouch);
  ctx.fillRect(1 - stride, -7 + crouch, 2, 7 - crouch);

  // Jacket / torso
  ctx.fillStyle = hurt ? PALETTE.danger : PALETTE.wood;
  ctx.fillRect(-4, -15 + crouch + bob, 8, 8);
  ctx.fillStyle = PALETTE.woodLight;
  ctx.fillRect(-2, -14 + crouch + bob, 4, 6);

  // Head
  ctx.fillStyle = '#f2d0b6';
  ctx.fillRect(-3, -22 + crouch + bob, 6, 7);
  // Hair
  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(-3, -23 + crouch + bob, 6, 2);
  // Eye
  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(1, -20 + crouch + bob, 1, 2);

  // Arm / weapon swing
  ctx.fillStyle = PALETTE.woodLight;
  if (attacking) {
    ctx.fillRect(3, -15 + crouch + bob, 8, 2);
    ctx.fillStyle = PALETTE.textMain;
    ctx.fillRect(9, -17 + crouch + bob, 5, 2);
  } else {
    ctx.fillRect(2, -14 + crouch + bob, 3, 5);
  }

  ctx.restore();
}

export function drawZombieSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  type: ZombieType,
  facing: -1 | 1,
  animTime: number,
  state: string,
  hitFlash: number
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const isMoving = state === 'chase' || state === 'investigate' || state === 'idle';
  const speedFreq = state === 'chase' ? 11 : 5;
  const bob = isMoving ? (Math.floor(animTime * speedFreq) % 2 === 0 ? 0 : -1) : 0;

  ctx.save();
  ctx.translate(px, py);
  if (facing === -1) ctx.scale(-1, 1);

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(-5, -1, 10, 2);

  const skinColor =
    hitFlash > 0
      ? PALETTE.textMain
      : type === 'runner'
        ? '#c95d63'
        : type === 'blind'
          ? '#9e9bb8'
          : PALETTE.zombieGreen;

  const clothColor =
    hitFlash > 0
      ? PALETTE.textMain
      : type === 'runner'
        ? '#54242b'
        : type === 'blind'
          ? '#3b3954'
          : '#2d4a36';

  const stride = isMoving ? Math.round(Math.sin(animTime * speedFreq) * 2) : 0;

  // Legs
  ctx.fillStyle = clothColor;
  ctx.fillRect(-3 + stride, -7, 2, 7);
  ctx.fillRect(1 - stride, -7, 2, 7);

  // Torso (blind zombie slightly hunched & bulkier)
  const w = type === 'blind' ? 9 : 8;
  ctx.fillStyle = clothColor;
  ctx.fillRect(-Math.floor(w / 2), -15 + bob, w, 8);

  // Head
  ctx.fillStyle = skinColor;
  ctx.fillRect(-3, -22 + bob, 6, 7);

  // Eyes / distinct silhouette
  if (type === 'blind') {
    // Bandaged/empty eyes + prominent ears
    ctx.fillStyle = PALETTE.bgDarkest;
    ctx.fillRect(-3, -20 + bob, 6, 2);
    ctx.fillStyle = PALETTE.danger;
    ctx.fillRect(-4, -21 + bob, 1, 3);
  } else {
    ctx.fillStyle = type === 'runner' ? PALETTE.warning : PALETTE.danger;
    ctx.fillRect(1, -20 + bob, 2, 2);
  }

  // Outstretched zombie arms
  ctx.fillStyle = skinColor;
  const reach = state === 'chase' || state === 'attack' ? 6 : 4;
  ctx.fillRect(2, -14 + bob, reach, 2);

  ctx.restore();
}

export function drawNpcSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  shirtColor: string = '#8d6e4a'
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(px - 5, py - 1, 10, 2);
  // Legs
  ctx.fillStyle = '#4a4766';
  ctx.fillRect(px - 4, py - 9, 8, 9);
  // Shirt
  ctx.fillStyle = shirtColor;
  ctx.fillRect(px - 4, py - 16, 8, 7);
  // Head & hair
  ctx.fillStyle = '#e8c4a8';
  ctx.fillRect(px - 3, py - 22, 6, 6);
  ctx.fillStyle = PALETTE.textSub;
  ctx.fillRect(px - 3, py - 23, 6, 2);
}

export function drawCorpseSprite(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const px = Math.round(x);
  const py = Math.round(y);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(px - 8, py - 2, 16, 2);
  ctx.fillStyle = '#2d4a36';
  ctx.fillRect(px - 7, py - 5, 10, 4);
  ctx.fillStyle = PALETTE.zombieGreen;
  ctx.fillRect(px + 3, py - 6, 5, 5);
}

export function drawItemIcon(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  x: number,
  y: number
): void {
  const px = Math.round(x);
  const py = Math.round(y);

  switch (itemId) {
    case 'canned_food':
      ctx.fillStyle = PALETTE.textSub;
      ctx.fillRect(px + 4, py + 3, 8, 10);
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(px + 4, py + 6, 8, 4);
      break;
    case 'bread':
      ctx.fillStyle = PALETTE.wood;
      ctx.fillRect(px + 3, py + 6, 10, 6);
      ctx.fillStyle = PALETTE.woodLight;
      ctx.fillRect(px + 4, py + 5, 8, 3);
      break;
    case 'cooked_meal':
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 3, py + 8, 10, 4);
      ctx.fillStyle = PALETTE.warning;
      ctx.fillRect(px + 4, py + 5, 8, 3);
      break;
    case 'water_dirty':
      ctx.fillStyle = '#5a7d4c';
      ctx.fillRect(px + 5, py + 4, 6, 9);
      ctx.fillStyle = PALETTE.wood;
      ctx.fillRect(px + 6, py + 2, 4, 2);
      break;
    case 'water_clean':
      ctx.fillStyle = PALETTE.water;
      ctx.fillRect(px + 5, py + 4, 6, 9);
      ctx.fillStyle = PALETTE.cleanWater;
      ctx.fillRect(px + 6, py + 6, 4, 5);
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 6, py + 2, 4, 2);
      break;
    case 'bottle_empty':
      ctx.fillStyle = PALETTE.detailLight;
      ctx.strokeStyle = PALETTE.textSub;
      ctx.fillRect(px + 5, py + 4, 6, 9);
      ctx.fillStyle = PALETTE.bgDark;
      ctx.fillRect(px + 6, py + 5, 4, 7);
      break;
    case 'bucket':
      ctx.fillStyle = PALETTE.water;
      ctx.fillRect(px + 4, py + 5, 8, 8);
      ctx.fillStyle = PALETTE.textSub;
      ctx.fillRect(px + 4, py + 3, 8, 2);
      break;
    case 'rain_basin':
      ctx.fillStyle = PALETTE.wood;
      ctx.fillRect(px + 2, py + 7, 12, 5);
      ctx.fillStyle = PALETTE.water;
      ctx.fillRect(px + 3, py + 6, 10, 2);
      break;
    case 'purify_tab':
      ctx.fillStyle = PALETTE.cleanWater;
      ctx.fillRect(px + 4, py + 4, 8, 8);
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 5, py + 5, 2, 2);
      ctx.fillRect(px + 9, py + 9, 2, 2);
      break;
    case 'bandage':
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 3, py + 5, 10, 6);
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(px + 7, py + 6, 2, 4);
      ctx.fillRect(px + 6, py + 7, 4, 2);
      break;
    case 'painkiller':
      ctx.fillStyle = PALETTE.warning;
      ctx.fillRect(px + 5, py + 5, 6, 7);
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 5, py + 3, 6, 2);
      break;
    case 'antibiotic':
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(px + 4, py + 6, 4, 4);
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillRect(px + 8, py + 6, 4, 4);
      break;
    case 'knife':
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 8, py + 3, 2, 7);
      ctx.fillStyle = PALETTE.wood;
      ctx.fillRect(px + 7, py + 10, 4, 4);
      break;
    case 'bat':
      ctx.fillStyle = PALETTE.woodLight;
      ctx.fillRect(px + 4, py + 10, 3, 3);
      ctx.fillRect(px + 6, py + 7, 3, 4);
      ctx.fillRect(px + 8, py + 4, 4, 4);
      break;
    case 'pan':
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(px + 4, py + 4, 7, 7);
      ctx.fillStyle = PALETTE.bgDarkest;
      ctx.fillRect(px + 5, py + 5, 5, 5);
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(px + 7, py + 11, 2, 3);
      break;
    case 'pistol':
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(px + 4, py + 5, 9, 3);
      ctx.fillStyle = PALETTE.wallLight;
      ctx.fillRect(px + 5, py + 8, 3, 5);
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 4, py + 5, 8, 1);
      break;
    case 'shotgun':
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(px + 3, py + 6, 11, 2);
      ctx.fillStyle = PALETTE.wood;
      ctx.fillRect(px + 2, py + 8, 6, 3);
      ctx.fillRect(px + 7, py + 8, 4, 2);
      break;
    case 'ammo_pistol':
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillRect(px + 4, py + 5, 2, 7);
      ctx.fillRect(px + 7, py + 5, 2, 7);
      ctx.fillRect(px + 10, py + 5, 2, 7);
      ctx.fillStyle = PALETTE.warning;
      ctx.fillRect(px + 4, py + 5, 2, 2);
      ctx.fillRect(px + 7, py + 5, 2, 2);
      ctx.fillRect(px + 10, py + 5, 2, 2);
      break;
    case 'ammo_shotgun':
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(px + 4, py + 5, 3, 7);
      ctx.fillRect(px + 9, py + 5, 3, 7);
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillRect(px + 4, py + 10, 3, 2);
      ctx.fillRect(px + 9, py + 10, 3, 2);
      break;
    case 'nails':
      ctx.fillStyle = PALETTE.textSub;
      ctx.fillRect(px + 4, py + 4, 2, 8);
      ctx.fillRect(px + 7, py + 5, 2, 7);
      ctx.fillRect(px + 10, py + 4, 2, 8);
      break;
    case 'plank':
      ctx.fillStyle = PALETTE.wood;
      ctx.fillRect(px + 2, py + 6, 12, 5);
      ctx.fillStyle = PALETTE.woodLight;
      ctx.fillRect(px + 2, py + 7, 12, 2);
      break;
    case 'iron_bar':
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(px + 2, py + 6, 12, 4);
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 3, py + 7, 10, 1);
      break;
    case 'hammer':
      ctx.fillStyle = PALETTE.textSub;
      ctx.fillRect(px + 4, py + 3, 8, 3);
      ctx.fillStyle = PALETTE.wood;
      ctx.fillRect(px + 7, py + 6, 2, 8);
      break;
    case 'bolt_cutter':
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(px + 4, py + 7, 3, 6);
      ctx.fillRect(px + 9, py + 7, 3, 6);
      ctx.fillStyle = PALETTE.textSub;
      ctx.fillRect(px + 5, py + 3, 6, 4);
      break;
    case 'flashlight':
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(px + 3, py + 6, 8, 4);
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillRect(px + 11, py + 5, 2, 6);
      break;
    case 'battery':
      ctx.fillStyle = PALETTE.warning;
      ctx.fillRect(px + 5, py + 4, 6, 8);
      ctx.fillStyle = PALETTE.bgDarkest;
      ctx.fillRect(px + 5, py + 8, 6, 4);
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 7, py + 3, 2, 1);
      break;
    case 'radio':
      ctx.fillStyle = PALETTE.wallLight;
      ctx.fillRect(px + 4, py + 5, 8, 8);
      ctx.fillStyle = PALETTE.textSub;
      ctx.fillRect(px + 10, py + 2, 1, 3);
      ctx.fillStyle = PALETTE.cleanWater;
      ctx.fillRect(px + 6, py + 7, 4, 2);
      break;
    case 'lighter':
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(px + 5, py + 6, 6, 7);
      ctx.fillStyle = PALETTE.warning;
      ctx.fillRect(px + 7, py + 3, 2, 3);
      break;
    case 'fuel':
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(px + 4, py + 4, 8, 9);
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillRect(px + 6, py + 7, 4, 3);
      break;
    case 'book':
      ctx.fillStyle = PALETTE.moss;
      ctx.fillRect(px + 4, py + 3, 8, 10);
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 5, py + 4, 1, 8);
      break;
    case 'music_box':
      ctx.fillStyle = PALETTE.woodLight;
      ctx.fillRect(px + 4, py + 6, 8, 7);
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillRect(px + 7, py + 3, 2, 3);
      break;
    case 'bottle_glass':
      ctx.fillStyle = PALETTE.moss;
      ctx.fillRect(px + 5, py + 5, 6, 8);
      ctx.fillRect(px + 7, py + 2, 2, 3);
      break;
    case 'cloth':
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillRect(px + 4, py + 5, 8, 6);
      ctx.fillStyle = PALETTE.textSub;
      ctx.fillRect(px + 5, py + 6, 6, 2);
      break;
    case 'charcoal':
      ctx.fillStyle = '#252336';
      ctx.fillRect(px + 4, py + 5, 8, 6);
      ctx.fillStyle = PALETTE.wallLight;
      ctx.fillRect(px + 5, py + 6, 3, 2);
      break;
    case 'rope':
      ctx.fillStyle = PALETTE.woodLight;
      ctx.fillRect(px + 4, py + 4, 8, 8);
      ctx.fillStyle = PALETTE.bgDark;
      ctx.fillRect(px + 6, py + 6, 4, 4);
      break;
    case 'bell_trap':
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillRect(px + 5, py + 5, 6, 6);
      ctx.fillStyle = PALETTE.wood;
      ctx.fillRect(px + 3, py + 4, 10, 2);
      break;
    case 'decoy_radio':
      ctx.fillStyle = PALETTE.warning;
      ctx.fillRect(px + 4, py + 5, 8, 7);
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(px + 6, py + 7, 4, 3);
      break;
    default:
      ctx.fillStyle = PALETTE.detailLight;
      ctx.fillRect(px + 4, py + 4, 8, 8);
      break;
  }
}

export function drawTrashIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  active: boolean
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const mainColor = active ? PALETTE.danger : PALETTE.textSub;
  const trimColor = active ? PALETTE.warmLight : PALETTE.detailLight;

  // Handle & Lid
  ctx.fillStyle = trimColor;
  ctx.fillRect(px + 5, py + 1, 4, 2);
  ctx.fillStyle = mainColor;
  ctx.fillRect(px + 2, py + 3, 10, 2);
  // Bin body
  ctx.fillRect(px + 3, py + 6, 8, 8);
  // Ribs
  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(px + 5, py + 7, 1, 5);
  ctx.fillRect(px + 8, py + 7, 1, 5);
}

export function drawHelicopterSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  rotorPhase: number,
  variant: 'rescue' | 'black' = 'rescue'
): void {
  const px = Math.round(x);
  const py = Math.round(baseY);
  const isBlack = variant === 'black';

  // Landing skids
  ctx.fillStyle = isBlack ? '#3a3a4a' : PALETTE.detailLight;
  ctx.fillRect(px - 22, py - 2, 44, 2);
  ctx.fillRect(px - 14, py - 6, 2, 4);
  ctx.fillRect(px + 12, py - 6, 2, 4);

  // Tail boom & tail rotor
  ctx.fillStyle = isBlack ? '#12111a' : PALETTE.moss;
  ctx.fillRect(px + 18, py - 18, 26, 5);
  ctx.fillRect(px + 40, py - 24, 4, 10);
  if (isBlack) {
    ctx.fillStyle = '#484561';
    ctx.fillRect(px + 18, py - 18, 26, 1);
  }
  ctx.fillStyle = isBlack ? '#8a86a8' : PALETTE.textMain;
  if (Math.floor(rotorPhase * 24) % 2 === 0) {
    ctx.fillRect(px + 41, py - 27, 2, 12);
  } else {
    ctx.fillRect(px + 37, py - 22, 10, 2);
  }

  // Main cabin
  ctx.fillStyle = isBlack ? '#12111c' : PALETTE.moss;
  ctx.fillRect(px - 26, py - 24, 48, 18);
  if (isBlack) {
    ctx.strokeStyle = '#5c587a';
    ctx.strokeRect(px - 26.5, py - 24.5, 49, 19);
  }
  ctx.fillStyle = isBlack ? PALETTE.danger : PALETTE.cleanWater;
  ctx.fillRect(px - 24, py - 14, 44, 2);

  // Cockpit windshield & open rescue door
  ctx.fillStyle = isBlack ? '#8c1d28' : PALETTE.water;
  ctx.fillRect(px - 24, py - 22, 12, 8);
  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(px - 6, py - 21, 14, 13); // open bay
  ctx.fillStyle = isBlack ? PALETTE.danger : PALETTE.warmLight;
  ctx.fillRect(px - 4, py - 20, 10, 2);

  // Rotor mast & spinning blades
  ctx.fillStyle = isBlack ? '#5c587a' : PALETTE.textSub;
  ctx.fillRect(px - 2, py - 29, 4, 5);
  const bladeHalf = Math.floor(rotorPhase * 28) % 2 === 0 ? 44 : 26;
  ctx.fillStyle = isBlack ? '#8a86a8' : PALETTE.textMain;
  ctx.fillRect(px - bladeHalf, py - 30, bladeHalf * 2, 2);

  // Beacon light
  if (Math.floor(rotorPhase * 5) % 2 === 0) {
    ctx.fillStyle = PALETTE.danger;
    ctx.fillRect(px + 10, py - 26, 3, 2);
  }
}
