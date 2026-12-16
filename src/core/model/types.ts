// Datový model dle SPEC.md. Jednotky: celé mm, souřadnice v rovině patra (y dolů jako na obrazovce).

export type Status = 'estimated' | 'measured' | 'derived';

export interface Measured {
  value: number;
  status: Status;
}

export interface PNode { id: string; x: number; y: number; locked: boolean }

export type WallType = 'exterior' | 'loadBearing' | 'partition' | 'drywall';
/**
 * Zarovnání kreslené čáry zdi:
 *  - 'inner'  čára je vnitřní líc (tloušťka roste na opačnou stranu než místnost),
 *  - 'outer'  čára je vnější líc,
 *  - 'center' čára je osa.
 * Strana „místnosti“ se určuje z topologie (viz geometry/topology), ne ze směru kreslení.
 */
export type Justify = 'inner' | 'outer' | 'center';

export interface Wall {
  id: string;
  a: string;
  b: string;
  thickness: Measured;
  justify: Justify;
  type: WallType;
  height: number | null;
}

export type DimensionKind = 'wallLength' | 'diagonal' | 'angle' | 'openingOffset' | 'free';
export interface Dimension {
  id: string;
  kind: DimensionKind;
  refs: string[];
  face?: 'inner' | 'outer' | 'center';
  value: number;
  status: Status;
  measuredAt?: string;
  /** původně naměřená hodnota, než byl nesoulad rozpuštěn (viz resolveDimsCommand) */
  measuredValue?: number;
}

export type OpeningKind = 'window' | 'balconyDoor' | 'door' | 'slidingDoor' | 'passage' | 'niche';
export interface Opening {
  id: string;
  wall: string;
  kind: OpeningKind;
  offset: { value: number; from: 'a' | 'b'; status: Status };
  width: Measured;
  height: number;
  sill: number;
  hinge: 'a' | 'b' | null;
  swing: 'left' | 'right' | null;
}

export interface Room {
  id: string;
  name: string;
  type: string;
  seed: { x: number; y: number };
  /** světlá výška místnosti v mm (volitelná) */
  height?: number;
}

export type FurnitureCategory = 'bedroom' | 'living' | 'dining' | 'kitchen' | 'bathroom' | 'other';

/** Položka vybavení v Planneru. x, y = střed v mm, rotation ve stupních. */
export interface Furniture {
  id: string;
  catalogId: string | null;
  name: string;
  category: FurnitureCategory;
  /** tvar půdorysu (výchozí obdélník); u kruhu je w = d = průměr */
  shape?: 'rect' | 'circle';
  /** strana ramene rohové sedačky (L / P) */
  side?: 'L' | 'R';
  w: number; d: number; h: number;
  x: number; y: number;
  rotation: number;
  room: string | null;
  /** přilepení ke zdi: poloha se počítá ze zdi, takže jede s ní */
  wall: { id: string; offset: number; /** strana zdi, na které leží plocha (výchozí L) */ side?: 'L' | 'R' } | null;
  clearance: { front: number; left: number; right: number; back: number };
  locked: boolean;
  /** přípojné body pro pozdější profese (voda, odpad, silový přívod…) */
  connections: unknown[];
}

/**
 * Vrstvy patra. Nové vrstvy (elektro, ZTI, klima…) se přidají sem jako další pole;
 * `normalizeFloor` doplní chybějící, takže starší projekty zůstanou otevíratelné.
 */
export interface FloorLayers {
  furniture: Furniture[];
}

export interface Floor {
  id: string;
  name: string;
  elevation: number;
  ceilingHeight: number;
  nodes: PNode[];
  walls: Wall[];
  dimensions: Dimension[];
  openings: Opening[];
  rooms: Room[];
  photos: unknown[];
  layers: FloorLayers;
}

export interface Project {
  version: 1;
  project: { id: string; name: string; created: string };
  floors: Floor[];
  layers: { electrical: unknown[]; plumbing: unknown[]; hvac: unknown[]; furniture: unknown[] };
}

/** Kolekce patra, nad kterými pracuje historie. Vrstvy leží v `floor.layers`. */
export type Collection = 'nodes' | 'walls' | 'dimensions' | 'openings' | 'rooms' | 'furniture';

export const WALL_PRESETS: Record<WallType, { thickness: number }> = {
  exterior: { thickness: 400 },
  loadBearing: { thickness: 250 },
  partition: { thickness: 100 },
  drywall: { thickness: 100 },
};

/** Výchozí rozměry otvorů (mm). `sill` = parapet / práh. */
export const OPENING_PRESETS: Record<OpeningKind, { width: number; height: number; sill: number; hinged: boolean }> = {
  window: { width: 1200, height: 1500, sill: 900, hinged: false },
  balconyDoor: { width: 900, height: 2100, sill: 0, hinged: true },
  door: { width: 900, height: 2100, sill: 0, hinged: true },
  slidingDoor: { width: 1000, height: 2100, sill: 0, hinged: false },
  passage: { width: 900, height: 2100, sill: 0, hinged: false },
  niche: { width: 800, height: 1500, sill: 300, hinged: false },
};

export const OPENING_NAMES: Record<OpeningKind, string> = {
  window: 'Okno', balconyDoor: 'Balkonové dveře', door: 'Dveře', slidingDoor: 'Posuvné dveře', passage: 'Průchod', niche: 'Nika',
};
