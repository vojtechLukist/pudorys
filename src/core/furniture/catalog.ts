import raw from './catalog.json';
import type { Furniture, FurnitureCategory } from '../model/types';

export interface CatalogItem {
  id: string;
  name: string;
  category: FurnitureCategory;
  shape?: 'rect' | 'circle';
  w: number; d: number; h: number;
  clearance: Furniture['clearance'];
  /** u vlastní šablony: id katalogové položky, podle které se kreslí značka */
  base?: string;
}

export const CATALOG: CatalogItem[] = raw.items as CatalogItem[];

export const CATEGORY_NAMES: Record<FurnitureCategory, string> = {
  bedroom: 'Ložnice', living: 'Obývák', dining: 'Jídelna', kitchen: 'Kuchyň', bathroom: 'Koupelna', other: 'Ostatní',
};
const ALL: FurnitureCategory[] = ['bedroom', 'living', 'dining', 'kitchen', 'bathroom', 'other'];

/** Pořadí kategorií v knihovně podle typu místnosti (typy z panelu místnosti); neznámý typ = vše. */
export function categoriesForRoom(roomType: string | null | undefined): FurnitureCategory[] {
  const first: Record<string, FurnitureCategory[]> = {
    kitchen: ['kitchen', 'dining'], living: ['living', 'dining'], bedroom: ['bedroom'], bathroom: ['bathroom'],
    wc: ['bathroom'], pantry: ['kitchen'], office: ['other'], hall: ['other'],
  };
  const head = (roomType && first[roomType]) || [];
  return [...head, ...ALL.filter((c) => !head.includes(c))];
}

export const itemsIn = (cat: FurnitureCategory, catalog: CatalogItem[] = CATALOG): CatalogItem[] => catalog.filter((i) => i.category === cat);

/** Nová položka z katalogu (bez id – doplní se při vložení). */
export function furnitureFrom(item: CatalogItem, at: { x: number; y: number }, room: string | null = null): Omit<Furniture, 'id'> {
  return {
    catalogId: item.base ?? item.id, name: item.name, category: item.category, shape: item.shape ?? 'rect',
    ...(item.id === 'sofa-corner' || item.base === 'sofa-corner' ? { side: 'R' as const } : {}), w: item.w, d: item.d, h: item.h, x: Math.round(at.x), y: Math.round(at.y), rotation: 0,
    room, wall: null, clearance: { ...item.clearance }, locked: false, connections: [],
  };
}
