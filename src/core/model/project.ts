import type { Collection, Floor, Project } from './types';

export function createFloor(id = 'f1', name = 'Přízemí', ceilingHeight = 2600): Floor {
  return { id, name, elevation: 0, ceilingHeight, nodes: [], walls: [], dimensions: [], openings: [], rooms: [], photos: [] };
}

export function createProject(name: string, created = new Date().toISOString().slice(0, 10), id = 'p1'): Project {
  return {
    version: 1,
    project: { id, name, created },
    floors: [createFloor()],
    layers: { electrical: [], plumbing: [], hvac: [], furniture: [] },
  };
}

const PREFIX: Record<Collection, string> = { nodes: 'n', walls: 'w', dimensions: 'd', openings: 'o', rooms: 'r' };

/** Nejbližší volné id (n1, n2, …). Deterministické, bez globálního čítače. */
export function nextId(floor: Floor, coll: Collection, taken: Iterable<string> = []): string {
  const used = new Set<string>([...floor[coll].map((i: { id: string }) => i.id), ...taken]);
  let k = 1;
  while (used.has(PREFIX[coll] + k)) k++;
  return PREFIX[coll] + k;
}
