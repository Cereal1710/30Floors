import { FLOOR_TILES_WIDTH, MIN_FLOOR, STAIRS_TILE_X, ZOMBIE_MAX_FLOOR } from '../config';

export interface GridNode {
  tileX: number;
  floor: number;
}

function keyOf(tileX: number, floor: number): number {
  return (floor - MIN_FLOOR) * 64 + tileX;
}

export function findTilePath(
  startTileX: number,
  startFloor: number,
  goalTileX: number,
  goalFloor: number
): GridNode[] {
  const clampedStartX = Math.max(1, Math.min(FLOOR_TILES_WIDTH - 2, startTileX));
  const clampedGoalX = Math.max(1, Math.min(FLOOR_TILES_WIDTH - 2, goalTileX));
  const sFloor = Math.max(MIN_FLOOR, Math.min(ZOMBIE_MAX_FLOOR, startFloor));
  const gFloor = Math.max(MIN_FLOOR, Math.min(ZOMBIE_MAX_FLOOR, goalFloor));

  if (clampedStartX === clampedGoalX && sFloor === gFloor) {
    return [{ tileX: clampedGoalX, floor: gFloor }];
  }

  const startKey = keyOf(clampedStartX, sFloor);
  const goalKey = keyOf(clampedGoalX, gFloor);

  const open: number[] = [startKey];
  const openSet = new Set<number>([startKey]);
  const cameFrom = new Map<number, number>();
  const gScore = new Map<number, number>([[startKey, 0]]);
  const fScore = new Map<number, number>([
    [startKey, Math.abs(clampedGoalX - clampedStartX) + Math.abs(gFloor - sFloor) * 6]
  ]);

  const decode = (k: number): GridNode => ({
    floor: MIN_FLOOR + Math.floor(k / 64),
    tileX: k % 64
  });

  let iterations = 0;
  while (open.length > 0 && iterations < 500) {
    iterations++;
    let bestIdx = 0;
    let bestF = fScore.get(open[0]) ?? Infinity;
    for (let i = 1; i < open.length; i++) {
      const f = fScore.get(open[i]) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        bestIdx = i;
      }
    }

    const currentKey = open[bestIdx];
    if (currentKey === goalKey) {
      const path: GridNode[] = [];
      let cur: number | undefined = currentKey;
      while (cur !== undefined && cur !== startKey) {
        path.push(decode(cur));
        cur = cameFrom.get(cur);
      }
      path.reverse();
      return path;
    }

    open.splice(bestIdx, 1);
    openSet.delete(currentKey);

    const cur = decode(currentKey);
    const neighbors: Array<{ key: number; cost: number }> = [];

    if (cur.tileX > 1) {
      neighbors.push({ key: keyOf(cur.tileX - 1, cur.floor), cost: 1 });
    }
    if (cur.tileX < FLOOR_TILES_WIDTH - 2) {
      neighbors.push({ key: keyOf(cur.tileX + 1, cur.floor), cost: 1 });
    }

    if (Math.abs(cur.tileX - STAIRS_TILE_X) <= 1) {
      if (cur.floor < ZOMBIE_MAX_FLOOR) {
        neighbors.push({ key: keyOf(STAIRS_TILE_X, cur.floor + 1), cost: 4 });
      }
      if (cur.floor > MIN_FLOOR) {
        neighbors.push({ key: keyOf(STAIRS_TILE_X, cur.floor - 1), cost: 4 });
      }
    }

    const curG = gScore.get(currentKey) ?? Infinity;
    for (const nb of neighbors) {
      const tentativeG = curG + nb.cost;
      if (tentativeG < (gScore.get(nb.key) ?? Infinity)) {
        cameFrom.set(nb.key, currentKey);
        gScore.set(nb.key, tentativeG);
        const nNode = decode(nb.key);
        const h = Math.abs(clampedGoalX - nNode.tileX) + Math.abs(gFloor - nNode.floor) * 6;
        fScore.set(nb.key, tentativeG + h);
        if (!openSet.has(nb.key)) {
          open.push(nb.key);
          openSet.add(nb.key);
        }
      }
    }
  }

  return [{ tileX: clampedGoalX, floor: gFloor }];
}
