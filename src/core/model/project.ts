import type { Collection, Floor, FloorLayers, Project } from './types';

export function createFloor(id = 'f1', name = 'Přízemí', ceilingHeight = 2600): Floor {
  return { id, name, elevation: 0, ceilingHeight, nodes: [], walls: [], dimensions: [], openings: [], rooms: [], photos: [], layers: { furniture: [] } };
}

export function createProject(name: string, created = new Date().toISOString().slice(0, 10), id = 'p1'): Project {
  return {
    version: 1,
    project: { id, name, created },
    floors: [createFloor()],
    layers: { electrical: [], plumbing: [], hvac: [], furniture: [] },
  };
}

const PREFIX: Record<Collection, string> = { nodes: 'n', walls: 'w', dimensions: 'd', openings: 'o', rooms: 'r', furniture: 'fu', roofPlanes: 'rp', roofOpenings: 'ro', dormers: 'dm', obstacles: 'ob', annotations: 'an' };

/** Doplní vrstvy, které starší soubor nemá (např. nábytek). Vrací stejný objekt. */
export function normalizeFloor(f: Floor): Floor {
  const l = ((f as Partial<Floor>).layers ??= { furniture: [] }) as Partial<FloorLayers>;
  l.furniture ??= [];
  f.roofPlanes ??= [];
  f.roofOpenings ??= [];
  f.dormers ??= [];
  f.obstacles ??= [];
  f.annotations ??= [];
  return f;
}

/** Pole kolekce uvnitř patra (vrstvy leží v `floor.layers`). */
export function collectionOf(floor: Floor, coll: Collection): { id: string }[] {
  if (coll === 'furniture') return floor.layers.furniture;
  if (coll === 'roofPlanes') return (floor.roofPlanes ??= []);
  if (coll === 'roofOpenings') return (floor.roofOpenings ??= []);
  if (coll === 'dormers') return (floor.dormers ??= []);
  if (coll === 'obstacles') return (floor.obstacles ??= []);
  if (coll === 'annotations') return (floor.annotations ??= []);
  return floor[coll];
}

/** Nejbližší volné id (n1, n2, …). Deterministické, bez globálního čítače. */
export function nextId(floor: Floor, coll: Collection, taken: Iterable<string> = []): string {
  const used = new Set<string>([...collectionOf(floor, coll).map((i) => i.id), ...taken]);
  let k = 1;
  while (used.has(PREFIX[coll] + k)) k++;
  return PREFIX[coll] + k;
}
