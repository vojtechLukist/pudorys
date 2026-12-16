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

/** Způsob, jakým se sklon roviny zjistil v terénu (viz PODKROVI.md §3). Původní hodnoty se neztrácejí. */
export type RoofMeasure =
  /** výška stropu + vodorovná vzdálenost od paty k místu, kde šikmina přechází v rovný strop */
  | { method: 'ceilingRun'; values: { ceiling: number; run: number } }
  /** délka šikminy po povrchu od paty ke stropu + výška stropu */
  | { method: 'slopeLength'; values: { slopeLength: number; ceiling: number } }
  /** dvě výšky ke šikmině (svisle), každá se vzdáleností od paty (kolmo od paty dovnitř) */
  | { method: 'twoHeights'; values: { h1: number; d1: number; h2: number; d2: number } };

/**
 * Střešní rovina. `eave` je čára paty (zlom u nadezdívky); rovina od ní stoupá na stranu `direction`:
 * +1 = vpravo při pohledu z a do b (na obrazovce s y dolů), −1 = vlevo.
 * `boundary` (volitelný polygon) omezuje, kde rovina platí; null = celá polorovina.
 */
export interface RoofPlane {
  id: string;
  eave: { a: { x: number; y: number }; b: { x: number; y: number } };
  eaveHeight: Measured;
  pitchDeg: Measured;
  direction: 1 | -1;
  boundary: { x: number; y: number }[] | null;
  measure: RoofMeasure | null;
}

/**
 * Střešní okno na rovině. `offset` = vzdálenost levého okraje od začátku paty (a) podél paty,
 * `lengthOnSlope` = délka po šikmině, `sillHeight` = výška spodní hrany od podlahy.
 * (Šířka, délka i výška jsou Measured, aby je průvodce rozměry prošel jako ostatní rozměry.)
 */
export interface RoofOpening {
  id: string;
  plane: string;
  kind: 'roofWindow';
  offset: Measured;
  width: Measured;
  lengthOnSlope: Measured;
  sillHeight: Measured;
}

/**
 * Vikýř: obdélník v půdorysu napojený na rovinu. Podél paty zabírá <offset, offset + width>,
 * kolmo od paty <setback, setback + depth>. Uvnitř obdélníku se rovina vyřízne a platí `ceilingHeight` vikýře.
 */
export interface Dormer {
  id: string;
  plane: string;
  offset: Measured;
  width: Measured;
  setback: number;
  depth: number;
  ceilingHeight: number;
}

/**
 * Překážka v podkroví (pro kontrolu nábytku). Obdélník se středem x, y, otočený o `rotation` °.
 * sloupek / komín: `h` = výška horní hrany (null = až do stropu, překážka v celé výšce);
 * vaznice / kleština: `h` = výška spodní hrany od podlahy (pod ní se dá projít a postavit nízký nábytek).
 */
export type ObstacleKind = 'post' | 'purlin' | 'tie' | 'chimney';
export interface Obstacle {
  id: string;
  kind: ObstacleKind;
  x: number; y: number; w: number; d: number;
  rotation: number;
  h: number | null;
}
export const OBSTACLE_NAMES: Record<ObstacleKind, string> = { post: 'Sloupek', purlin: 'Vaznice', tie: 'Kleština', chimney: 'Komín' };
export const OBSTACLE_PRESETS: Record<ObstacleKind, { w: number; d: number; h: number | null }> = {
  post: { w: 140, d: 140, h: null },
  purlin: { w: 3000, d: 140, h: 1700 },
  tie: { w: 3000, d: 140, h: 2000 },
  chimney: { w: 500, d: 500, h: null },
};

/**
 * Poznámka ve výkresu (text). `size` = výška písma ve skutečném měřítku v mm (zadává se v cm, libovolně).
 * x, y = střed textového rámečku. U `callout` platí `anchor` pro konec šipky (`leaderTo`), jinak pro celou poznámku;
 * `anchor.offset` je posun od referenčního bodu prvku (střed zdi / otvoru, těžiště místnosti), takže poznámka jede s ním.
 */
export type AnnotationKind = 'title' | 'label' | 'callout' | 'workNote';
export interface Annotation {
  id: string;
  kind: AnnotationKind;
  text: string;
  x: number; y: number;
  rotation: number;
  size: number;
  bold: boolean;
  anchor: { type: 'wall' | 'room' | 'opening'; id: string; offset: { x: number; y: number } } | null;
  leaderTo: { x: number; y: number } | null;
  /** rezervováno (nadpis svázaný s názvem patra); nadpisy jsou teď volný text, vždy false */
  linkedToFloorName: boolean;
  print: boolean;
}
export const ANNOTATION_NAMES: Record<AnnotationKind, string> = { title: 'Nadpis', label: 'Popisek', callout: 'Popisek s odkazem', workNote: 'Pracovní poznámka' };
/** Předvolby výšky písma v mm (S / M / L); libovolnou hodnotu lze zadat. */
export const NOTE_SIZES = { S: 120, M: 200, L: 350 } as const;
export const NOTE_DEFAULTS: Record<AnnotationKind, { text: string; size: number; bold: boolean; print: boolean }> = {
  title: { text: 'NADPIS', size: 400, bold: true, print: true },
  label: { text: 'Popisek', size: NOTE_SIZES.M, bold: false, print: true },
  callout: { text: 'Popisek', size: NOTE_SIZES.M, bold: false, print: true },
  workNote: { text: 'Poznámka', size: NOTE_SIZES.M, bold: false, print: false },
};

export const DEFAULT_HEIGHT_CONTOURS = [1200, 1500, 2200];

export interface Floor {
  id: string;
  name: string;
  elevation: number;
  ceilingHeight: number;
  /** rovný strop jen v této části patra (polygon); null/chybí = v celém patře */
  ceilingArea?: { x: number; y: number }[] | null;
  /** přiznané podkroví do špičky: rovný strop se nepoužije, platí jen střešní roviny */
  noFlatCeiling?: boolean;
  /** střešní roviny (podkroví); bez nich se patro chová jako dosud */
  roofPlanes?: RoofPlane[];
  roofOpenings?: RoofOpening[];
  dormers?: Dormer[];
  obstacles?: Obstacle[];
  /** poznámky ve výkresu; chybí = žádné */
  annotations?: Annotation[];
  /** výšky vrstevnic v mm; chybí = DEFAULT_HEIGHT_CONTOURS */
  heightContours?: number[];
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
export type Collection = 'nodes' | 'walls' | 'dimensions' | 'openings' | 'rooms' | 'furniture' | 'roofPlanes' | 'roofOpenings' | 'dormers' | 'obstacles' | 'annotations';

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
