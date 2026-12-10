import { FLOOR_TILES_WIDTH, MIN_FLOOR, STAIRS_TILE_X, TILE_SIZE, ZOMBIE_MAX_FLOOR } from '../config';
import { AudioEngine } from '../core/audio';
import { GameData, GameState, NpcState, ZombieState } from '../types';
import { isDoorBlockingAt, spawnSingleZombie } from './building';
import { NoiseSystem } from './noise';
import { findTilePath } from './pathfinding';

export interface ZombieUpdateResult {
  playerHitDamage: number;
  alarmTriggered: boolean;
  killedNpcs: string[];
}

function findVisibleUnrecruitedNpc(
  zombie: ZombieState,
  state: GameState,
  sightPx: number
): NpcState | null {
  if (sightPx <= 0 || zombie.floor > ZOMBIE_MAX_FLOOR) return null;
  let best: NpcState | null = null;
  let bestDist = Infinity;
  for (const npc of state.npcs) {
    if (!npc.alive || npc.recruited || npc.floor !== zombie.floor) continue;
    const dist = Math.abs(npc.x - zombie.x);
    if (dist > sightPx || dist >= bestDist) continue;
    if (isDoorBlockingAt(state, zombie.floor, zombie.x, npc.x)) continue;
    best = npc;
    bestDist = dist;
  }
  return best;
}

function canZombieSeePlayer(zombie: ZombieState, state: GameState, sightPx: number): boolean {
  if (sightPx <= 0) return false;
  if (zombie.floor !== state.player.floor) return false;

  const dx = state.player.x - zombie.x;
  const dist = Math.abs(dx);
  const effectiveSight =
    state.player.flashlightOn || state.player.headlampOn
      ? sightPx * 1.55
      : state.player.sneaking
        ? sightPx * 0.65
        : sightPx;
  if (dist > effectiveSight) return false;

  // Check closed door between zombie and player
  if (isDoorBlockingAt(state, zombie.floor, zombie.x, state.player.x)) {
    return false;
  }
  return true;
}

function moveZombieAlong(
  zombie: ZombieState,
  targetX: number,
  targetFloor: number,
  speed: number,
  dt: number,
  state: GameState
): void {
  // Hotel room-confined zombies never leave their room or enter the hallway
  if (zombie.confinedRoomId) {
    const dx = targetX - zombie.x;
    if (Math.abs(dx) < 2) return;
    const dir: -1 | 1 = dx > 0 ? 1 : -1;
    zombie.facing = dir;
    const proposedX = zombie.x + dir * speed * dt;
    zombie.x = Math.max(zombie.patrolMinX, Math.min(zombie.patrolMaxX, proposedX));
    return;
  }

  const startTile = Math.floor(zombie.x / TILE_SIZE);
  const goalTile = Math.floor(targetX / TILE_SIZE);
  const path = findTilePath(startTile, zombie.floor, goalTile, targetFloor);
  const nextNode = path[0];
  if (!nextNode) return;

  const nextFloor = Math.max(MIN_FLOOR, Math.min(ZOMBIE_MAX_FLOOR, nextNode.floor));
  if (nextFloor !== zombie.floor) {
    // Only climb/descend when near stairs, never above ZOMBIE_MAX_FLOOR (28)
    const stairsPx = STAIRS_TILE_X * TILE_SIZE + 8;
    if (Math.abs(zombie.x - stairsPx) <= 10) {
      zombie.floor = nextFloor;
      zombie.x = stairsPx;
    } else {
      const dir = stairsPx > zombie.x ? 1 : -1;
      zombie.facing = dir;
      zombie.x += dir * speed * dt;
    }
    return;
  }

  const destX = nextNode.tileX * TILE_SIZE + 8;
  const dx = destX - zombie.x;
  if (Math.abs(dx) < 2) return;
  const dir: -1 | 1 = dx > 0 ? 1 : -1;
  zombie.facing = dir;
  const proposedX = zombie.x + dir * speed * dt;

  const blockingDoor = isDoorBlockingAt(state, zombie.floor, zombie.x, proposedX);
  if (blockingDoor) {
    // Zombies cannot open closed home door during day, or locked doors; regular unlocked doors get pushed open if chasing!
    if (blockingDoor.id !== 'f30_home' && !blockingDoor.locked && zombie.state === 'chase') {
      state.openDoors[blockingDoor.id] = true;
    } else {
      return;
    }
  }

  zombie.x = Math.max(20, Math.min((FLOOR_TILES_WIDTH - 2) * TILE_SIZE, proposedX));
}

export function updateZombies(
  state: GameState,
  data: GameData,
  noise: NoiseSystem,
  audio: AudioEngine,
  dt: number
): ZombieUpdateResult {
  let playerHitDamage = 0;
  let alarmTriggered = false;
  const killedNpcs: string[] = [];

  // Floor 1 continuous zombie spawning (ground corridor)
  state.floor1SpawnTimer += dt;
  if (state.floor1SpawnTimer >= 3.0) {
    state.floor1SpawnTimer = 0;
    const f1Count = state.zombies.filter((z) => z.floor === 1).length;
    if (f1Count < 24) {
      const spawnTile = Math.random() < 0.5 ? 9 : 34;
      const zType = Math.random() < 0.35 ? 'runner' : 'shambler';
      spawnSingleZombie(state, data, 1, spawnTile, zType);
    }
  }

  // High noise alarm pulls zombies within <= ZOMBIE_MAX_FLOOR (28)
  if (state.noise.level >= 86 && state.noise.alarmCooldown <= 0) {
    state.noise.alarmCooldown = 14;
    alarmTriggered = true;
    audio.play('alarm', 0, 0.8, 'Báo động! Tiếng ồn lớn đang kéo zombie tới!');
    const clampedTargetFloor = Math.min(ZOMBIE_MAX_FLOOR, state.player.floor);
    for (const z of state.zombies) {
      if (Math.abs(z.floor - state.player.floor) <= 2 && z.state !== 'chase') {
        z.state = 'investigate';
        z.targetX = state.player.x;
        z.targetFloor = clampedTargetFloor;
      }
    }
  }

  for (const z of state.zombies) {
    if (z.hitFlash > 0) z.hitFlash = Math.max(0, z.hitFlash - dt);
    if (z.attackTimer > 0) z.attackTimer = Math.max(0, z.attackTimer - dt);

    const def = data.enemies[z.type];
    const floorDist = Math.abs(z.floor - state.player.floor);
    const xDist = Math.abs(z.x - state.player.x);

    // Distant zombie AI throttling (Section 13.5 + cross-building optimization)
    z.aiAccum += dt;
    const aiStep =
      xDist > 520 || floorDist >= 3 ? 0.65 : floorDist === 2 ? 0.32 : 0.08;
    const runAi = z.aiAccum >= aiStep;
    const stepDt = runAi ? z.aiAccum : 0;
    if (runAi) z.aiAccum = 0;

    if (!runAi) continue;

    // Zombies cannot hear or chase into Floors 29 or 30, and main-building zombies ignore hotel
    const isHotelZombie = z.building === 'hotel' || !!z.confinedRoomId;
    const playerInSameZone = isHotelZombie
      ? state.player.x >= FLOOR_TILES_WIDTH * TILE_SIZE
      : state.player.x <= FLOOR_TILES_WIDTH * TILE_SIZE && state.player.floor <= ZOMBIE_MAX_FLOOR;
    const rawHeard = playerInSameZone ? noise.heardBy(z, def.hearing) : null;
    const heard =
      rawHeard && (isHotelZombie || rawHeard.floor <= ZOMBIE_MAX_FLOOR) ? rawHeard : null;
    const sees = canZombieSeePlayer(z, state, def.sight);
    const seesNpc = sees ? null : findVisibleUnrecruitedNpc(z, state, def.sight);
    const pan = Math.max(-1, Math.min(1, (z.x - state.player.x) / 220));

    switch (z.state) {
      case 'idle': {
        // Gentle patrol
        const nextX = z.x + z.facing * def.speed * 0.45 * stepDt;
        if (nextX <= z.patrolMinX) {
          z.x = z.patrolMinX;
          z.facing = 1;
        } else if (nextX >= z.patrolMaxX) {
          z.x = z.patrolMaxX;
          z.facing = -1;
        } else if (!isDoorBlockingAt(state, z.floor, z.x, nextX)) {
          z.x = nextX;
        } else {
          z.facing = z.facing === 1 ? -1 : 1;
        }

        if (sees) {
          z.state = 'chase';
          z.lostTimer = 0;
          if (floorDist <= 1) audio.play('zombie_growl', pan, 0.7, 'Tiếng zombie gầm gừ');
        } else if (seesNpc) {
          z.state = 'chase';
          z.lostTimer = 0;
          z.targetX = seesNpc.x;
          z.targetFloor = seesNpc.floor;
        } else if (heard) {
          z.state = 'investigate';
          z.targetX = heard.x;
          z.targetFloor = heard.floor;
        }
        break;
      }

      case 'investigate': {
        if (sees) {
          z.state = 'chase';
          z.lostTimer = 0;
          break;
        }
        if (seesNpc) {
          z.state = 'chase';
          z.lostTimer = 0;
          z.targetX = seesNpc.x;
          z.targetFloor = seesNpc.floor;
          break;
        }
        if (heard) {
          z.targetX = heard.x;
          z.targetFloor = heard.floor;
        }
        const tx = z.targetX ?? z.x;
        const tf = z.targetFloor ?? z.floor;
        if (z.floor === tf && Math.abs(z.x - tx) <= 10) {
          z.state = 'look';
          z.waitTimer = 3.2;
        } else {
          moveZombieAlong(z, tx, tf, def.speed * 0.85, stepDt, state);
        }
        break;
      }

      case 'look': {
        z.waitTimer -= stepDt;
        if (sees) {
          z.state = 'chase';
          z.lostTimer = 0;
        } else if (seesNpc) {
          z.state = 'chase';
          z.lostTimer = 0;
          z.targetX = seesNpc.x;
          z.targetFloor = seesNpc.floor;
        } else if (heard) {
          z.state = 'investigate';
          z.targetX = heard.x;
          z.targetFloor = heard.floor;
        } else if (z.waitTimer <= 0) {
          z.state = 'idle';
        }
        break;
      }

      case 'chase': {
        if (sees) {
          z.lostTimer = 0;
          z.targetX = state.player.x;
          z.targetFloor = state.player.floor;
        } else if (seesNpc) {
          z.lostTimer = 0;
          z.targetX = seesNpc.x;
          z.targetFloor = seesNpc.floor;
        } else if (heard) {
          z.targetX = heard.x;
          z.targetFloor = heard.floor;
          z.lostTimer = Math.max(0, z.lostTimer - stepDt * 0.5);
        } else {
          z.lostTimer += stepDt;
        }

        if (z.lostTimer >= def.loseTrackSeconds) {
          z.state = 'investigate';
          break;
        }

        const inRange =
          z.floor === state.player.floor &&
          Math.abs(z.x - state.player.x) <= def.attack.range &&
          !isDoorBlockingAt(state, z.floor, z.x, state.player.x);

        if (inRange) {
          z.state = 'attack';
        } else if (
          !sees &&
          seesNpc &&
          Math.abs(z.x - seesNpc.x) <= def.attack.range &&
          !isDoorBlockingAt(state, z.floor, z.x, seesNpc.x)
        ) {
          z.facing = seesNpc.x >= z.x ? 1 : -1;
          if (z.attackTimer <= 0) {
            z.attackTimer = def.attack.rate;
            seesNpc.hp = Math.max(0, seesNpc.hp - def.attack.damage);
            if (seesNpc.hp <= 0) {
              seesNpc.alive = false;
              killedNpcs.push(seesNpc.name);
            }
          }
        } else {
          const chaseFloor = Math.max(
            MIN_FLOOR,
            Math.min(ZOMBIE_MAX_FLOOR, z.targetFloor ?? state.player.floor)
          );
          moveZombieAlong(z, z.targetX ?? state.player.x, chaseFloor, def.speed, stepDt, state);
        }
        break;
      }

      case 'attack': {
        const inRange =
          z.floor === state.player.floor &&
          Math.abs(z.x - state.player.x) <= def.attack.range + 4 &&
          !isDoorBlockingAt(state, z.floor, z.x, state.player.x);

        if (!inRange) {
          z.state = 'chase';
          break;
        }
        z.facing = state.player.x >= z.x ? 1 : -1;
        if (z.attackTimer <= 0) {
          z.attackTimer = def.attack.rate;
          playerHitDamage += def.attack.damage;
          audio.play('hit', pan, 0.9, 'Bạn bị zombie tấn công!');
        }
        break;
      }
    }
  }

  return { playerHitDamage, alarmTriggered, killedNpcs };
}
