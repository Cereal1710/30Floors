import { DIFFICULTY_MODS, FLOOR_HEIGHT_PX, PALETTE, TILE_SIZE } from '../config';
import { GameState, NoiseEvent, NoiseRing, ZombieState } from '../types';

export class NoiseSystem {
  public events: NoiseEvent[] = [];
  public rings: NoiseRing[] = [];

  public emit(
    state: GameState,
    x: number,
    floor: number,
    amount: number,
    radiusTiles: number,
    color: string = PALETTE.warning
  ): void {
    const diffMult = DIFFICULTY_MODS[state.difficulty].noiseMult;
    const hasStorm = state.activeEvent?.effects.some((e) => e.type === 'storm_mask') ?? false;
    const stormMult = hasStorm ? 0.65 : 1.0;

    const radiusPx = radiusTiles * TILE_SIZE * diffMult * stormMult;
    state.noise.level = Math.min(100, state.noise.level + amount);
    state.noise.dayTotal += amount;
    if (state.noise.level > state.noise.peak) {
      state.noise.peak = state.noise.level;
    }

    const y = this.floorBaselineY(floor);
    this.events.push({
      x,
      y,
      floor,
      radius: radiusPx,
      strength: amount,
      age: 0
    });
    this.rings.push({
      x,
      y: y - 10,
      floor,
      maxRadius: Math.max(18, radiusPx),
      age: 0,
      duration: 0.75,
      color
    });
  }

  public floorBaselineY(floor: number): number {
    // Higher floor number = smaller Y (upwards)
    return (31 - floor) * FLOOR_HEIGHT_PX + 48;
  }

  public update(dt: number, state: GameState, moving: boolean): void {
    const decay = state.player.sneaking ? 4 : moving ? 6 : 10;
    state.noise.level = Math.max(0, state.noise.level - decay * dt);
    if (state.noise.alarmCooldown > 0) {
      state.noise.alarmCooldown = Math.max(0, state.noise.alarmCooldown - dt);
    }

    for (const ev of this.events) ev.age += dt;
    this.events = this.events.filter((ev) => ev.age < 1.1);

    for (const ring of this.rings) ring.age += dt;
    this.rings = this.rings.filter((r) => r.age < r.duration);
  }

  public heardBy(zombie: ZombieState, hearingPx: number): NoiseEvent | null {
    let best: NoiseEvent | null = null;
    let bestScore = 0;

    for (const e of this.events) {
      const floorDiff = Math.abs(e.floor - zombie.floor);
      if (floorDiff > 1) continue;
      if (floorDiff === 1 && e.strength < 16) continue;

      const floorPenalty = floorDiff === 1 ? 80 : 0;
      const dx = Math.abs(e.x - zombie.x);
      const effectiveDist = dx + floorPenalty;
      const maxReach = Math.min(e.radius, hearingPx);
      if (effectiveDist > maxReach || maxReach <= 0) continue;

      const score = e.strength * (1 - effectiveDist / maxReach);
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }
}
