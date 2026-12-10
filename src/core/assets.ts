import { EnemyDef, EventDef, GameData, ItemDef, LootTables, NoteDef, RecipeDef, ZombieType } from '../types';

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Không thể tải dữ liệu: ${url} (${res.status})`);
  }
  return (await res.json()) as T;
}

export async function loadGameData(): Promise<GameData> {
  const [items, recipes, lootTables, enemies, events, notes] = await Promise.all([
    fetchJson<Record<string, ItemDef>>('./data/items.json'),
    fetchJson<RecipeDef[]>('./data/recipes.json'),
    fetchJson<LootTables>('./data/loot_tables.json'),
    fetchJson<Record<ZombieType, EnemyDef>>('./data/enemies.json'),
    fetchJson<EventDef[]>('./data/events.json'),
    fetchJson<NoteDef[]>('./data/notes.json')
  ]);
  return { items, recipes, lootTables, enemies, events, notes };
}
