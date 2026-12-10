import { ItemDef, ItemStack } from '../types';

export function countItem(slots: (ItemStack | null)[], itemId: string): number {
  let total = 0;
  for (const s of slots) {
    if (s && s.id === itemId) total += s.count;
  }
  return total;
}

export function addItem(
  slots: (ItemStack | null)[],
  itemsDef: Record<string, ItemDef>,
  itemId: string,
  count: number,
  ageDays = 0
): number {
  const def = itemsDef[itemId];
  if (!def || count <= 0) return count;
  let remaining = count;

  if (def.stackable) {
    for (const s of slots) {
      if (s && s.id === itemId && s.count < def.maxStack) {
        const take = Math.min(remaining, def.maxStack - s.count);
        s.count += take;
        remaining -= take;
        if (remaining <= 0) return 0;
      }
    }
  }

  for (let i = 0; i < slots.length; i++) {
    if (!slots[i]) {
      const take = def.stackable ? Math.min(remaining, def.maxStack) : 1;
      slots[i] = { id: itemId, count: take, ageDays };
      remaining -= take;
      if (remaining <= 0) return 0;
    }
  }

  return remaining;
}

export function removeItem(slots: (ItemStack | null)[], itemId: string, count: number): boolean {
  if (countItem(slots, itemId) < count) return false;
  let remaining = count;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (s && s.id === itemId) {
      const take = Math.min(remaining, s.count);
      s.count -= take;
      remaining -= take;
      if (s.count <= 0) {
        slots[i] = null;
      }
      if (remaining <= 0) return true;
    }
  }
  return true;
}

export function moveSlot(
  fromSlots: (ItemStack | null)[],
  fromIdx: number,
  toSlots: (ItemStack | null)[],
  itemsDef: Record<string, ItemDef>
): boolean {
  const stack = fromSlots[fromIdx];
  if (!stack) return false;
  const leftover = addItem(toSlots, itemsDef, stack.id, stack.count, stack.ageDays ?? 0);
  if (leftover === stack.count) return false;
  if (leftover === 0) {
    fromSlots[fromIdx] = null;
  } else {
    stack.count = leftover;
  }
  return true;
}

export function agePerishables(
  slots: (ItemStack | null)[],
  itemsDef: Record<string, ItemDef>,
  spoilRate = 1
): string[] {
  const spoiled: string[] = [];
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s || s.id === 'pistol') continue;
    const def = itemsDef[s.id];
    if (!def || def.spoilDays == null) continue;
    s.ageDays = (s.ageDays ?? 0) + spoilRate;
    if (s.ageDays >= def.spoilDays) {
      spoiled.push(def.name);
      slots[i] = null;
    }
  }
  return spoiled;
}

const CATEGORY_ORDER: Record<string, number> = {
  weapon: 1,
  tool: 2,
  medical: 3,
  food: 4,
  water: 5,
  container: 6,
  defense: 7,
  throwable: 8,
  material: 9,
  morale: 10,
  story: 11
};

export function swapOrStackSlot(
  fromSlots: (ItemStack | null)[],
  fromIdx: number,
  toSlots: (ItemStack | null)[],
  toIdx: number,
  itemsDef: Record<string, ItemDef>
): boolean {
  if (fromSlots === toSlots && fromIdx === toIdx) return false;
  const src = fromSlots[fromIdx];
  if (!src) return false;
  const dst = toSlots[toIdx];
  if (!dst) {
    toSlots[toIdx] = src;
    fromSlots[fromIdx] = null;
    return true;
  }
  const def = itemsDef[src.id];
  if (dst.id === src.id && def?.stackable && dst.count < def.maxStack) {
    const take = Math.min(src.count, def.maxStack - dst.count);
    dst.count += take;
    src.count -= take;
    if (src.count <= 0) fromSlots[fromIdx] = null;
    return true;
  }
  toSlots[toIdx] = src;
  fromSlots[fromIdx] = dst;
  return true;
}

export function findSingleStackDuplicates(
  slots: (ItemStack | null)[],
  itemsDef: Record<string, ItemDef>
): Array<{ itemId: string; name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const s of slots) {
    if (!s || s.id === 'pistol') continue;
    const def = itemsDef[s.id];
    if (!def || !def.stackable || def.maxStack <= 1) {
      counts.set(s.id, (counts.get(s.id) ?? 0) + s.count);
    }
  }
  const result: Array<{ itemId: string; name: string; count: number }> = [];
  for (const [itemId, count] of counts.entries()) {
    if (count >= 2) {
      result.push({ itemId, name: itemsDef[itemId]?.name ?? itemId, count });
    }
  }
  return result;
}

export function dedupeSingleStackItems(
  slots: (ItemStack | null)[],
  itemsDef: Record<string, ItemDef>
): number {
  const seen = new Set<string>();
  let removed = 0;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s || s.id === 'pistol') continue;
    const def = itemsDef[s.id];
    if (!def || !def.stackable || def.maxStack <= 1) {
      if (seen.has(s.id)) {
        slots[i] = null;
        removed += 1;
      } else {
        seen.add(s.id);
        s.count = 1;
      }
    }
  }
  return removed;
}

export function sortSlots(
  slots: (ItemStack | null)[],
  itemsDef: Record<string, ItemDef>
): void {
  const merged: ItemStack[] = [];
  for (const s of slots) {
    if (!s) continue;
    const def = itemsDef[s.id];
    if (def?.stackable && def.maxStack > 1) {
      let rem = s.count;
      for (const m of merged) {
        if (m.id === s.id && m.count < def.maxStack) {
          const take = Math.min(rem, def.maxStack - m.count);
          m.count += take;
          m.ageDays = Math.max(m.ageDays ?? 0, s.ageDays ?? 0);
          rem -= take;
          if (rem <= 0) break;
        }
      }
      while (rem > 0) {
        const take = Math.min(rem, def.maxStack);
        merged.push({ id: s.id, count: take, ageDays: s.ageDays ?? 0 });
        rem -= take;
      }
    } else {
      merged.push({ id: s.id, count: s.count, ageDays: s.ageDays ?? 0 });
    }
  }

  merged.sort((a, b) => {
    const da = itemsDef[a.id];
    const db = itemsDef[b.id];
    const ca = CATEGORY_ORDER[da?.category ?? 'story'] ?? 99;
    const cb = CATEGORY_ORDER[db?.category ?? 'story'] ?? 99;
    if (ca !== cb) return ca - cb;
    const nameCmp = (da?.name ?? a.id).localeCompare(db?.name ?? b.id, 'vi');
    if (nameCmp !== 0) return nameCmp;
    return b.count - a.count;
  });

  for (let i = 0; i < slots.length; i++) {
    slots[i] = i < merged.length ? merged[i] : null;
  }
}
